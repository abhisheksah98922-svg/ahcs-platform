#!/usr/bin/env node
/**
 * AHCS Phase 3 — Real Local S3-Compatible (MinIO) + Private ClamAV (`clamd`) CI Script
 *
 * Strictly requires:
 *  - CI=true
 *  - Isolated loopback S3 endpoint (e.g. http://127.0.0.1:9000)
 *  - Isolated loopback ClamAV endpoint (e.g. 127.0.0.1:3310)
 *  - Synthetic benign files + official benign EICAR test string ONLY (zero real docs!)
 */
import crypto from 'crypto';
import net from 'net';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

async function scanWithClamd(host, port, buffer) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const socket = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('CLAMD_TIMEOUT'));
    }, 15000);
    socket.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.on('data', (d) => chunks.push(d));
    socket.on('end', () => {
      clearTimeout(timer);
      resolve(Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim());
    });
    socket.on('connect', () => {
      socket.write(Buffer.from('zINSTREAM\0', 'ascii'));
      const len = Buffer.alloc(4);
      len.writeUInt32BE(buffer.length, 0);
      socket.write(len);
      socket.write(buffer);
      const zero = Buffer.alloc(4);
      zero.writeUInt32BE(0, 0);
      socket.write(zero);
    });
  });
}

async function main() {
  assert(process.env.CI === 'true', 'Must run inside isolated CI runner (CI=true).');
  const s3Endpoint = process.env.KYC_S3_ENDPOINT || 'http://127.0.0.1:9000';
  const bucket = process.env.KYC_S3_BUCKET || 'ahcs-ci-private-kyc';
  const clamHost = process.env.CLAMAV_HOST || '127.0.0.1';
  const clamPort = Number(process.env.CLAMAV_PORT || '3310');

  assert(/127\.0\.0\.1|localhost/.test(s3Endpoint), 'S3 endpoint must be isolated loopback in CI.');
  assert(clamHost === '127.0.0.1' || clamHost === 'localhost', 'ClamAV host must be isolated loopback in CI.');

  const client = new S3Client({
    region: process.env.KYC_S3_REGION || 'ap-south-1',
    endpoint: s3Endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.KYC_S3_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.KYC_S3_SECRET_ACCESS_KEY || '',
    },
  });

  // 1. Ensure private test bucket exists
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
  }

  // 2. Put + Get + Verify AAD-bound AES-256-GCM ciphertext in real S3-compatible store
  const plaintext = Buffer.from('%PDF-1.4\n%AHCS-PHASE3-SYNTHETIC-CI-DOC\n', 'ascii');
  const sha = crypto.createHash('sha256').update(plaintext).digest('hex');
  const key = crypto.createHash('sha256').update(`kyc-obj-aes:${process.env.KYC_STORAGE_ENCRYPTION_KEY}`).digest();
  const objectKey = `kyc_doc_${crypto.randomBytes(16).toString('hex')}`;
  const iv = crypto.randomBytes(12);
  const aad = Buffer.from(`ahcs-kyc-aad-v1|${objectKey}|usr_ci|IDENTITY_DOC|${sha}|1|application/pdf`, 'utf8');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: `kyc-private/${objectKey}.enc`,
      Body: ciphertext,
      ContentType: 'application/octet-stream',
    })
  );
  const getRes = await client.send(new GetObjectCommand({ Bucket: bucket, Key: `kyc-private/${objectKey}.enc` }));
  const gotBytes = Buffer.from(await getRes.Body.transformToByteArray());
  assert(!gotBytes.includes(Buffer.from('SYNTHETIC-CI-DOC')), 'Stored S3 object must be encrypted ciphertext.');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(authTag);
  const recovered = Buffer.concat([decipher.update(gotBytes), decipher.final()]);
  assert(recovered.equals(plaintext), 'Decrypted S3 object must match original synthetic plaintext.');
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: `kyc-private/${objectKey}.enc` }));
  console.log('PASS: Real S3-compatible bucket Put/Get/AAD-decrypt/Delete verified');

  // 3. Real ClamAV scan: benign synthetic PDF -> OK
  const cleanVerdict = await scanWithClamd(clamHost, clamPort, plaintext);
  assert(/^stream:\s*OK$/i.test(cleanVerdict), `Expected benign scan OK, got: ${cleanVerdict}`);
  console.log('PASS: Real ClamAV INSTREAM returned CLEAN for synthetic PDF');

  // 4. Real ClamAV scan: official benign EICAR test string -> FOUND
  const eicar = Buffer.from(
    ['X5O!P%@AP[4\\PZX54(P^)', '7CC)7}$EICAR-STANDARD-', 'ANTIVIRUS-TEST-FILE!$H+H*'].join(''),
    'ascii'
  );
  const eicarVerdict = await scanWithClamd(clamHost, clamPort, eicar);
  assert(/FOUND$/i.test(eicarVerdict), `Expected EICAR rejection FOUND, got: ${eicarVerdict}`);
  console.log('PASS: Real ClamAV INSTREAM rejected official benign EICAR test file');

  console.log('\nALL PHASE 3 REAL S3 + CLAMAV CI ASSERTIONS PASSED.');
}

main().catch((err) => {
  console.error('FAIL:', err?.message || err);
  process.exit(1);
});
