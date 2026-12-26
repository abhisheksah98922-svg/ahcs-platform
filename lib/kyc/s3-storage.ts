import crypto from 'crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { resolveS3Config, S3ConfigResolved } from '@/lib/config/capabilities';
import { PersistentDatabaseError } from '@/lib/db/mode';

export interface S3AadContext {
  objectKey: string;
  ownerUserId: string;
  purpose: 'IDENTITY_DOC' | 'PORTRAIT_PHOTO';
  sha256Hex: string;
  evidenceVersion: number;
  mimeType: string;
}

/**
 * Canonical authenticated metadata string (AAD) bound to AES-256-GCM ciphertext.
 * Any swap of objectKey, ownerUserId, purpose, sha256Hex, evidenceVersion, or mimeType
 * fails GCM authentication tag verification immediately.
 */
export function buildEncryptionAad(ctx: S3AadContext): Buffer {
  const canonical = [
    'ahcs-kyc-aad-v1',
    ctx.objectKey,
    ctx.ownerUserId,
    ctx.purpose,
    ctx.sha256Hex,
    String(ctx.evidenceVersion),
    ctx.mimeType,
  ].join('|');
  return Buffer.from(canonical, 'utf8');
}

export function computeAadHash(aad: Buffer): string {
  return crypto.createHash('sha256').update(aad).digest('hex');
}

function getS3Client(config: S3ConfigResolved): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    maxAttempts: 2,
  });
}

function getPrivateS3Path(objectKey: string): string {
  if (!/^kyc_(doc|pht)_[a-f0-9]{32}$/.test(objectKey)) {
    throw new PersistentDatabaseError('Invalid object key format.', 400, 'INVALID_OBJECT_KEY');
  }
  return `kyc-private/${objectKey}.enc`;
}

export function encryptWithMetadataAad(params: {
  plaintext: Buffer;
  key: Buffer;
  aadContext: S3AadContext;
}): {
  ciphertext: Buffer;
  ivB64: string;
  authTagB64: string;
  aadHash: string;
} {
  const iv = crypto.randomBytes(12);
  const aad = buildEncryptionAad(params.aadContext);
  const cipher = crypto.createCipheriv('aes-256-gcm', params.key, iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(params.plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext,
    ivB64: iv.toString('base64url'),
    authTagB64: authTag.toString('base64url'),
    aadHash: computeAadHash(aad),
  };
}

export function decryptWithMetadataAad(params: {
  ciphertext: Buffer;
  key: Buffer;
  ivB64: string;
  authTagB64: string;
  aadContext: S3AadContext;
}): Buffer {
  const aad = buildEncryptionAad(params.aadContext);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    params.key,
    Buffer.from(params.ivB64, 'base64url')
  );
  decipher.setAAD(aad);
  decipher.setAuthTag(Buffer.from(params.authTagB64, 'base64url'));
  return Buffer.concat([decipher.update(params.ciphertext), decipher.final()]);
}

export async function putS3EncryptedObject(params: {
  objectKey: string;
  plaintext: Buffer;
  key: Buffer;
  aadContext: S3AadContext;
  configOverride?: S3ConfigResolved | null;
}): Promise<{
  ivB64: string;
  authTagB64: string;
  aadHash: string;
  storageKeyPath: string;
}> {
  const config = params.configOverride !== undefined ? params.configOverride : resolveS3Config();
  if (!config) {
    throw new PersistentDatabaseError(
      'Private S3-compatible object storage is not configured.',
      503,
      'S3_NOT_CONFIGURED'
    );
  }

  const encrypted = encryptWithMetadataAad({
    plaintext: params.plaintext,
    key: params.key,
    aadContext: params.aadContext,
  });

  const storageKeyPath = getPrivateS3Path(params.objectKey);
  const client = getS3Client(config);

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: storageKeyPath,
        Body: encrypted.ciphertext,
        ContentType: 'application/octet-stream',
        ...(config.sseAes256 ? { ServerSideEncryption: 'AES256' as const } : {}),
        Metadata: {
          'ahcs-enc': 'AES-256-GCM',
          'ahcs-version': String(params.aadContext.evidenceVersion),
          'ahcs-aad-hash': encrypted.aadHash,
        },
      })
    );
  } catch {
    throw new PersistentDatabaseError(
      'Unable to persist encrypted evidence to private object storage.',
      503,
      'S3_PUT_FAILED'
    );
  }

  return {
    ivB64: encrypted.ivB64,
    authTagB64: encrypted.authTagB64,
    aadHash: encrypted.aadHash,
    storageKeyPath,
  };
}

export async function getS3DecryptedObject(params: {
  objectKey: string;
  ivB64: string;
  authTagB64: string;
  key: Buffer;
  aadContext: S3AadContext;
  configOverride?: S3ConfigResolved | null;
}): Promise<Buffer> {
  const config = params.configOverride !== undefined ? params.configOverride : resolveS3Config();
  if (!config) {
    throw new PersistentDatabaseError(
      'Private S3-compatible object storage is not configured.',
      503,
      'S3_NOT_CONFIGURED'
    );
  }

  const storageKeyPath = getPrivateS3Path(params.objectKey);
  const client = getS3Client(config);

  let ciphertext: Buffer;
  try {
    const res = await client.send(
      new GetObjectCommand({
        Bucket: config.bucket,
        Key: storageKeyPath,
      })
    );
    if (!res.Body) {
      throw new PersistentDatabaseError('Encrypted evidence object body missing.', 404, 'OBJECT_NOT_FOUND');
    }
    const bytes = await res.Body.transformToByteArray();
    ciphertext = Buffer.from(bytes);
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) throw err;
    if (err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404) {
      throw new PersistentDatabaseError('Encrypted evidence object not found.', 404, 'OBJECT_NOT_FOUND');
    }
    throw new PersistentDatabaseError(
      'Unable to retrieve encrypted evidence from private object storage.',
      503,
      'S3_GET_FAILED'
    );
  }

  try {
    return decryptWithMetadataAad({
      ciphertext,
      key: params.key,
      ivB64: params.ivB64,
      authTagB64: params.authTagB64,
      aadContext: params.aadContext,
    });
  } catch {
    throw new PersistentDatabaseError(
      'Encrypted evidence integrity check failed.',
      409,
      'EVIDENCE_AAD_INTEGRITY_FAILED'
    );
  }
}

export async function deleteS3Object(
  objectKey: string,
  configOverride?: S3ConfigResolved | null
): Promise<boolean> {
  const config = configOverride !== undefined ? configOverride : resolveS3Config();
  if (!config) return false;
  if (!/^kyc_(doc|pht)_[a-f0-9]{32}$/.test(objectKey)) return false;

  const client = getS3Client(config);
  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: config.bucket,
        Key: getPrivateS3Path(objectKey),
      })
    );
    return true;
  } catch {
    return false;
  }
}
