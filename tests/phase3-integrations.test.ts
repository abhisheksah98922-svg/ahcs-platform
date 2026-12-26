import crypto from 'crypto';
import http from 'http';
import net from 'net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getSystemReadinessReport,
  isLiveKycEnabled,
  isLiveSmsOtpEnabled,
  resolveClamavConfig,
  resolveS3Config,
} from '@/lib/config/capabilities';
import {
  evaluateClamavSignatureFreshness,
  isEvidenceScanVerifiedClean,
  parseClamdInstreamResponse,
  scanBufferWithClamav,
} from '@/lib/kyc/clamav-scanner';
import {
  deleteS3Object,
  encryptWithMetadataAad,
  decryptWithMetadataAad,
  getS3DecryptedObject,
  putS3EncryptedObject,
  S3AadContext,
} from '@/lib/kyc/s3-storage';
import { sendDltTransactionalOtp } from '@/lib/auth/sms-dlt';
import { assertUploadAllowedInEnvironment } from '@/lib/kyc/object-storage';

const ENV_SNAPSHOT = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) delete process.env[key];
  }
  Object.assign(process.env, ENV_SNAPSHOT);
});

const STRONG_KEY_RAW = 'a'.repeat(40);
const STRONG_KEY_BUF = crypto.createHash('sha256').update(`kyc-obj-aes:${STRONG_KEY_RAW}`).digest();

// Official benign EICAR test string assembled at runtime so static source scanners stay quiet.
function makeBenignEicarBuffer(): Buffer {
  return Buffer.from(
    ['X5O!P%@AP[4\\PZX54(P^)', '7CC)7}$EICAR-STANDARD-', 'ANTIVIRUS-TEST-FILE!$H+H*'].join(''),
    'ascii'
  );
}

describe('Phase 3 capability gates (default OFF & fail closed)', () => {
  it('defaults live KYC and live SMS OTP OFF and reports blockers without leaking secrets', () => {
    delete process.env.AHCS_LIVE_KYC_ENABLED;
    delete process.env.AHCS_LIVE_SMS_OTP_ENABLED;
    delete process.env.AHCS_LEGAL_RETENTION_APPROVED;
    process.env.DATABASE_URL = 'postgresql://secretuser:supersecretpass@db.example.internal:5432/prod';
    process.env.KYC_S3_BUCKET = 'ahcs-ultra-private-bucket-name';
    process.env.KYC_S3_REGION = 'ap-south-1';
    process.env.KYC_S3_ACCESS_KEY_ID = 'AKIA_FAKE_KEY_VALUE';
    process.env.KYC_S3_SECRET_ACCESS_KEY = 'ULTRA_SECRET_VALUE_12345';
    process.env.CLAMAV_HOST = 'clamd.private.internal';

    expect(isLiveKycEnabled()).toBe(false);
    expect(isLiveSmsOtpEnabled()).toBe(false);

    const report = getSystemReadinessReport();
    expect(report.overallStatus).toBe('NOT_READY_FAIL_CLOSED');
    expect(report.capabilities.liveKycEnrollment.status).toBe('DISABLED_BY_FLAG');
    expect(report.capabilities.smsOtp.featureFlagEnabled).toBe(false);

    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('supersecretpass');
    expect(serialized).not.toContain('db.example.internal');
    expect(serialized).not.toContain('ahcs-ultra-private-bucket-name');
    expect(serialized).not.toContain('AKIA_FAKE_KEY_VALUE');
    expect(serialized).not.toContain('ULTRA_SECRET_VALUE_12345');
    expect(serialized).not.toContain('clamd.private.internal');
  });

  it('refuses live KYC if any single prerequisite (legal approval, ClamAV, key, S3) is missing', () => {
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/db';
    process.env.KYC_STORAGE_ENCRYPTION_KEY = STRONG_KEY_RAW;
    process.env.KYC_S3_BUCKET = 'priv-bucket';
    process.env.KYC_S3_REGION = 'ap-south-1';
    process.env.KYC_S3_ACCESS_KEY_ID = 'key-id';
    process.env.KYC_S3_SECRET_ACCESS_KEY = 'secret-val';
    process.env.CLAMAV_HOST = '127.0.0.1';
    process.env.AHCS_LIVE_KYC_ENABLED = 'true';

    // Missing legal retention approval -> OFF
    delete process.env.AHCS_LEGAL_RETENTION_APPROVED;
    expect(isLiveKycEnabled()).toBe(false);

    // Enable legal -> ON
    process.env.AHCS_LEGAL_RETENTION_APPROVED = 'true';
    expect(isLiveKycEnabled()).toBe(true);

    // Remove ClamAV -> OFF
    delete process.env.CLAMAV_HOST;
    expect(isLiveKycEnabled()).toBe(false);

    // Restore ClamAV, remove encryption key -> OFF
    process.env.CLAMAV_HOST = '127.0.0.1';
    delete process.env.KYC_STORAGE_ENCRYPTION_KEY;
    expect(isLiveKycEnabled()).toBe(false);
  });

  it('enforces TLS on S3 endpoints in hosted environments and rejects public malware scanners', () => {
    process.env.VERCEL_ENV = 'production';
    process.env.KYC_S3_BUCKET = 'priv-bucket';
    process.env.KYC_S3_REGION = 'ap-south-1';
    process.env.KYC_S3_ACCESS_KEY_ID = 'k';
    process.env.KYC_S3_SECRET_ACCESS_KEY = 's';
    process.env.KYC_S3_ENDPOINT = 'http://127.0.0.1:9000';
    process.env.AHCS_ALLOW_INSECURE_LOCAL_S3 = 'true';
    expect(resolveS3Config()).toBeNull(); // Never allow insecure HTTP on Vercel!

    process.env.KYC_S3_ENDPOINT = 'https://s3.ap-south-1.amazonaws.com';
    expect(resolveS3Config()?.region).toBe('ap-south-1');

    // Public scanners AND unencrypted public clamd hosts must be rejected!
    process.env.CLAMAV_HOST = 'www.virustotal.com';
    expect(resolveClamavConfig()).toBeNull();

    process.env.CLAMAV_HOST = '203.0.113.10';
    process.env.CLAMAV_TLS = 'false';
    delete process.env.CLAMAV_PRIVATE_NETWORK;
    expect(resolveClamavConfig()).toBeNull();

    // Authenticated TLS host accepted
    process.env.CLAMAV_TLS = 'true';
    expect(resolveClamavConfig()?.transportMode).toBe('TLS_AUTHENTICATED');

    // Private internal service host accepted
    process.env.CLAMAV_TLS = 'false';
    process.env.CLAMAV_HOST = 'clamd.private.svc';
    expect(resolveClamavConfig()?.transportMode).toBe('PRIVATE_NETWORK');
    expect(resolveClamavConfig()?.port).toBe(3310);
  });

  it('fails closed on production upload when live KYC gate is OFF even with fake keys', () => {
    process.env.VERCEL_ENV = 'production';
    delete process.env.AHCS_LIVE_KYC_ENABLED;
    process.env.KYC_S3_BUCKET = 'priv-bucket';
    process.env.KYC_S3_REGION = 'ap-south-1';
    process.env.KYC_S3_ACCESS_KEY_ID = 'k';
    process.env.KYC_S3_SECRET_ACCESS_KEY = 's';
    process.env.KYC_STORAGE_ENCRYPTION_KEY = STRONG_KEY_RAW;
    process.env.CLAMAV_HOST = 'clamd.internal';
    expect(() => assertUploadAllowedInEnvironment('+919000000101')).toThrow(/fail-closed/i);
  });
});

describe('Phase 3 private S3-compatible storage & metadata-bound AAD', () => {
  it('binds AES-256-GCM ciphertext strictly to metadata AAD (tamper fails auth tag)', () => {
    const plaintext = Buffer.from('%PDF-1.4\n%AHCS-SYNTHETIC\n', 'ascii');
    const ctx: S3AadContext = {
      objectKey: 'kyc_doc_0123456789abcdef0123456789abcdef',
      ownerUserId: 'usr_owner_1',
      purpose: 'IDENTITY_DOC',
      sha256Hex: crypto.createHash('sha256').update(plaintext).digest('hex'),
      evidenceVersion: 1,
      mimeType: 'application/pdf',
    };
    const enc = encryptWithMetadataAad({ plaintext, key: STRONG_KEY_BUF, aadContext: ctx });

    const dec = decryptWithMetadataAad({
      ciphertext: enc.ciphertext,
      key: STRONG_KEY_BUF,
      ivB64: enc.ivB64,
      authTagB64: enc.authTagB64,
      aadContext: ctx,
    });
    expect(dec.equals(plaintext)).toBe(true);

    // Swap ownerUserId -> GCM auth tag MUST fail!
    expect(() =>
      decryptWithMetadataAad({
        ciphertext: enc.ciphertext,
        key: STRONG_KEY_BUF,
        ivB64: enc.ivB64,
        authTagB64: enc.authTagB64,
        aadContext: { ...ctx, ownerUserId: 'usr_other_2' },
      })
    ).toThrow();

    // Swap evidenceVersion -> GCM auth tag MUST fail!
    expect(() =>
      decryptWithMetadataAad({
        ciphertext: enc.ciphertext,
        key: STRONG_KEY_BUF,
        ivB64: enc.ivB64,
        authTagB64: enc.authTagB64,
        aadContext: { ...ctx, evidenceVersion: 2 },
      })
    ).toThrow();
  });

  it('performs real @aws-sdk/client-s3 Put/Get/Delete against a local S3-protocol HTTP server', async () => {
    const objects = new Map<string, Buffer>();
    const server = http.createServer((req, res) => {
      const key = (req.url || '/').split('?')[0];
      if (req.method === 'PUT') {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          objects.set(key, Buffer.concat(chunks));
          res.writeHead(200, { ETag: '"synthetic-etag"' });
          res.end();
        });
        return;
      }
      if (req.method === 'GET') {
        const data = objects.get(key);
        if (!data) {
          res.writeHead(404, { 'Content-Type': 'application/xml' });
          res.end('<Error><Code>NoSuchKey</Code></Error>');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.end(data);
        return;
      }
      if (req.method === 'DELETE') {
        objects.delete(key);
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(405).end();
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as net.AddressInfo;

    try {
      const cfg = {
        endpoint: `http://127.0.0.1:${addr.port}`,
        region: 'ap-south-1',
        bucket: 'ahcs-test-private',
        accessKeyId: 'testkey',
        secretAccessKey: 'testsecret',
        forcePathStyle: true,
        sseAes256: false,
      };
      const objectKey = 'kyc_doc_abcdefabcdefabcdefabcdefabcdefab';
      const plaintext = Buffer.from('%PDF-1.4\n%SYNTHETIC-S3-TEST\n', 'ascii');
      const aadContext: S3AadContext = {
        objectKey,
        ownerUserId: 'usr_s3_owner',
        purpose: 'IDENTITY_DOC',
        sha256Hex: crypto.createHash('sha256').update(plaintext).digest('hex'),
        evidenceVersion: 1,
        mimeType: 'application/pdf',
      };

      const stored = await putS3EncryptedObject({
        objectKey,
        plaintext,
        key: STRONG_KEY_BUF,
        aadContext,
        configOverride: cfg,
      });

      const rawInBucket = objects.get(`/ahcs-test-private/kyc-private/${objectKey}.enc`);
      expect(rawInBucket).toBeDefined();
      expect(rawInBucket!.includes(Buffer.from('SYNTHETIC-S3-TEST'))).toBe(false); // Must be encrypted!

      const retrieved = await getS3DecryptedObject({
        objectKey,
        ivB64: stored.ivB64,
        authTagB64: stored.authTagB64,
        key: STRONG_KEY_BUF,
        aadContext,
        configOverride: cfg,
      });
      expect(retrieved.equals(plaintext)).toBe(true);

      // Tampered AAD fails closed
      await expect(
        getS3DecryptedObject({
          objectKey,
          ivB64: stored.ivB64,
          authTagB64: stored.authTagB64,
          key: STRONG_KEY_BUF,
          aadContext: { ...aadContext, ownerUserId: 'usr_wrong' },
          configOverride: cfg,
        })
      ).rejects.toThrow(/integrity check failed/i);

      expect(await deleteS3Object(objectKey, cfg)).toBe(true);
      expect(objects.size).toBe(0);
    } finally {
      server.close();
    }
  });
});

describe('Phase 3 private ClamAV INSTREAM scanner & verdict binding', () => {
  it('parses ClamAV responses strictly and fails closed on unknown replies', () => {
    expect(parseClamdInstreamResponse('stream: OK\0')).toEqual({ status: 'CLEAN', verdictDetail: 'OK' });
    expect(parseClamdInstreamResponse('stream: Eicar-Signature FOUND\0')).toEqual({
      status: 'REJECTED',
      verdictDetail: 'FOUND:Eicar-Signature',
    });
    expect(parseClamdInstreamResponse('INSTREAM size limit exceeded. ERROR')).toEqual({
      status: 'QUARANTINED',
      verdictDetail: 'INSTREAM size limit exceeded. ERROR',
    });
    expect(parseClamdInstreamResponse('')).toEqual({ status: 'QUARANTINED', verdictDetail: 'EMPTY_RESPONSE' });
  });

  it('scans benign vs benign EICAR via real local TCP clamd protocol server and fails closed on timeout', async () => {
    const eicar = makeBenignEicarBuffer();
    const server = net.createServer((socket) => {
      let buf = Buffer.alloc(0);
      let mode: 'WAIT' | 'INSTREAM' = 'WAIT';
      const payloadChunks: Buffer[] = [];
      let expectedChunk = -1;

      socket.on('data', (data) => {
        buf = Buffer.concat([buf, data]);
        if (mode === 'WAIT') {
          const nul = buf.indexOf(0);
          if (nul === -1) return;
          const cmd = buf.subarray(0, nul).toString('ascii');
          buf = buf.subarray(nul + 1);
          if (cmd === 'zVERSION') {
            socket.end('ClamAV 1.4.1/test-sig\0');
            return;
          }
          if (cmd === 'zINSTREAM') {
            mode = 'INSTREAM';
          }
        }
        while (mode === 'INSTREAM') {
          if (expectedChunk === -1) {
            if (buf.length < 4) return;
            expectedChunk = buf.readUInt32BE(0);
            buf = buf.subarray(4);
            if (expectedChunk === 0) {
              const full = Buffer.concat(payloadChunks);
              if (full.includes(Buffer.from('EICAR-STANDARD-ANTIVIRUS-TEST-FILE'))) {
                socket.end('stream: Eicar-Signature FOUND\0');
              } else {
                socket.end('stream: OK\0');
              }
              return;
            }
          }
          if (buf.length < expectedChunk) return;
          payloadChunks.push(buf.subarray(0, expectedChunk));
          buf = buf.subarray(expectedChunk);
          expectedChunk = -1;
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as net.AddressInfo;

    try {
      const cfg = {
        host: '127.0.0.1',
        port: addr.port,
        timeoutMs: 2000,
        useTls: false,
        maxSignatureAgeHours: 72,
        requireFreshSignatures: false,
        transportMode: 'PRIVATE_NETWORK' as const,
      };

      const benign = Buffer.from('%PDF-1.4\n%CLEAN-SYNTHETIC\n', 'ascii');
      const benignHash = crypto.createHash('sha256').update(benign).digest('hex');
      const cleanRes = await scanBufferWithClamav({
        buffer: benign,
        expectedSha256Hex: benignHash,
        evidenceVersion: 2,
        configOverride: cfg,
      });
      expect(cleanRes.status).toBe('CLEAN');
      expect(cleanRes.engine).toBe('CLAMAV_INSTREAM');
      expect(cleanRes.signatureVersion).toContain('ClamAV 1.4.1');
      expect(cleanRes.sha256Bound).toBe(benignHash);
      expect(cleanRes.evidenceVersion).toBe(2);

      // EICAR rejected
      const eicarRes = await scanBufferWithClamav({
        buffer: eicar,
        evidenceVersion: 1,
        configOverride: cfg,
      });
      expect(eicarRes.status).toBe('REJECTED');
      expect(eicarRes.verdictDetail).toContain('Eicar');

      // Verdict binding check rejects mismatched SHA or version!
      expect(
        isEvidenceScanVerifiedClean({
          scanStatus: cleanRes.status,
          scanEngine: cleanRes.engine,
          scanSha256Bound: cleanRes.sha256Bound,
          sha256Hex: benignHash,
          scanEvidenceVersion: cleanRes.evidenceVersion,
          evidenceVersion: 2,
          scannedAt: cleanRes.scannedAt,
        })
      ).toBe(true);
      expect(
        isEvidenceScanVerifiedClean({
          scanStatus: cleanRes.status,
          scanEngine: cleanRes.engine,
          scanSha256Bound: cleanRes.sha256Bound,
          sha256Hex: benignHash,
          scanEvidenceVersion: cleanRes.evidenceVersion,
          evidenceVersion: 3, // version mismatch!
          scannedAt: cleanRes.scannedAt,
        })
      ).toBe(false);
    } finally {
      server.close();
    }

    // Unconfigured scanner -> QUARANTINED (never fake CLEAN!)
    const uncfg = await scanBufferWithClamav({
      buffer: Buffer.from('abc'),
      evidenceVersion: 1,
      configOverride: null,
    });
    expect(uncfg.status).toBe('QUARANTINED');
    expect(uncfg.verdictDetail).toBe('SCANNER_NOT_CONFIGURED');

    // Timeout server -> QUARANTINED
    const hangServer = net.createServer(() => {});
    await new Promise<void>((resolve) => hangServer.listen(0, '127.0.0.1', () => resolve()));
    const hangAddr = hangServer.address() as net.AddressInfo;
    try {
      const timeoutRes = await scanBufferWithClamav({
        buffer: Buffer.from('abc'),
        evidenceVersion: 1,
        configOverride: {
          host: '127.0.0.1',
          port: hangAddr.port,
          timeoutMs: 150,
          useTls: false,
          maxSignatureAgeHours: 72,
          requireFreshSignatures: false,
          transportMode: 'PRIVATE_NETWORK',
        },
      });
      expect(timeoutRes.status).toBe('QUARANTINED');
      expect(timeoutRes.verdictDetail).toBe('SCANNER_TIMEOUT');
    } finally {
      hangServer.close();
    }
  });

  it('enforces ClamAV signature freshness and fails closed on stale/missing timestamps', () => {
    const now = new Date('2026-12-26T16:00:00Z');
    const fresh = evaluateClamavSignatureFreshness('ClamAV 1.4.1/27500/Sat Dec 26 08:00:00 2026', 72, now);
    expect(fresh.fresh).toBe(true);

    const stale = evaluateClamavSignatureFreshness('ClamAV 1.4.1/27400/Sun Dec 20 08:00:00 2026', 72, now);
    expect(stale.fresh).toBe(false);
    expect(stale.reason).toBe('SIGNATURE_STALE');

    const unknown = evaluateClamavSignatureFreshness('ClamAV 1.4.1/test-sig', 72, now);
    expect(unknown.fresh).toBe(false);
    expect(unknown.reason).toBe('SIGNATURE_DATE_UNKNOWN');
  });
});

describe('Phase 3 India DLT SMS OTP adapter (fake HTTP transport only)', () => {
  it('stays disabled when feature flag is OFF', async () => {
    let called = false;
    const res = await sendDltTransactionalOtp({
      mobile: '+919000000101',
      code: '123456',
      envOverride: {
        AHCS_LIVE_SMS_OTP_ENABLED: 'false',
        FAST2SMS_API_KEY: 'fake-key',
        FAST2SMS_SENDER_ID: 'AHCSIN',
        FAST2SMS_DLT_TEMPLATE_ID: '170700000000001',
        FAST2SMS_ENTITY_ID: '170100000000001',
      },
      fetchImpl: async () => {
        called = true;
        throw new Error('Should not be called');
      },
    });
    expect(called).toBe(false);
    expect(res.success).toBe(false);
    expect(res.code).toBe('SMS_FEATURE_FLAG_OFF');
  });

  it('requires complete official Fast2SMS DLT params (route=dlt and route=dlt_manual) and validates response strictly', async () => {
    // Missing DLT message ID / manual template -> refused
    const missing = await sendDltTransactionalOtp({
      mobile: '+919000000101',
      code: '654321',
      bypassGateForUnitTest: true,
      envOverride: { FAST2SMS_API_KEY: 'fake-key' },
    });
    expect(missing.success).toBe(false);
    expect(missing.code).toBe('DLT_CONFIG_INCOMPLETE');

    // Official route=dlt request (numeric DLT Manager message ID, no trailing pipe, no misused entity_id)
    let capturedBody: any = null;
    const ok = await sendDltTransactionalOtp({
      mobile: '+919000000101',
      code: '654321',
      bypassGateForUnitTest: true,
      envOverride: {
        FAST2SMS_API_KEY: 'fake-key',
        FAST2SMS_SENDER_ID: 'AHCSIN',
        FAST2SMS_DLT_MESSAGE_ID: '123456',
      },
      fetchImpl: async (_url, init) => {
        capturedBody = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({ return: true, request_id: 'req_dlt_123', message: ['Message sent successfully'] }),
          { status: 200 }
        );
      },
    });
    expect(ok.success).toBe(true);
    expect(ok.provider).toBe('FAST2SMS_DLT');
    expect(ok.messageId).toBe('req_dlt_123');
    expect(capturedBody.route).toBe('dlt');
    expect(capturedBody.sender_id).toBe('AHCSIN');
    expect(capturedBody.message).toBe('123456');
    expect(capturedBody.variables_values).toBe('654321');
    expect(capturedBody.entity_id).toBeUndefined();

    // Official route=dlt_manual request (exact approved template text + template_id + entity_id)
    let manualBody: any = null;
    const okManual = await sendDltTransactionalOtp({
      mobile: '+919000000101',
      code: '654321',
      bypassGateForUnitTest: true,
      envOverride: {
        FAST2SMS_API_KEY: 'fake-key',
        FAST2SMS_SENDER_ID: 'AHCSIN',
        FAST2SMS_DLT_TEMPLATE_ID: '170700000000001',
        FAST2SMS_ENTITY_ID: '170100000000001',
        FAST2SMS_DLT_MESSAGE_TEMPLATE: 'Your AHCS OTP is {#var#}. Valid for 5 minutes.',
      },
      fetchImpl: async (_url, init) => {
        manualBody = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({ return: true, request_id: 'req_manual_456', message: ['Message sent successfully'] }),
          { status: 200 }
        );
      },
    });
    expect(okManual.success).toBe(true);
    expect(manualBody.route).toBe('dlt_manual');
    expect(manualBody.message).toBe('Your AHCS OTP is 654321. Valid for 5 minutes.');
    expect(manualBody.template_id).toBe('170700000000001');
    expect(manualBody.entity_id).toBe('170100000000001');

    // HTTP 500 claiming return: true -> REJECTED!
    const badStatus = await sendDltTransactionalOtp({
      mobile: '+919000000101',
      code: '654321',
      bypassGateForUnitTest: true,
      envOverride: {
        FAST2SMS_API_KEY: 'fake-key',
        FAST2SMS_SENDER_ID: 'AHCSIN',
        FAST2SMS_DLT_MESSAGE_ID: '123456',
      },
      fetchImpl: async () => new Response(JSON.stringify({ return: true, request_id: 'req_bad' }), { status: 500 }),
    });
    expect(badStatus.success).toBe(false);
    expect(badStatus.code).toBe('SMS_PROVIDER_REJECTED');
    expect(JSON.stringify(badStatus)).not.toContain('654321');
    expect(JSON.stringify(badStatus)).not.toContain('9000000101');
  });
});
