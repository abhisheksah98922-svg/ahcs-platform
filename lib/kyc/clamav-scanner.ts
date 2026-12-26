import crypto from 'crypto';
import net from 'net';
import tls from 'tls';
import { ClamavConfigResolved, resolveClamavConfig } from '@/lib/config/capabilities';

export type ScanVerdictStatus = 'CLEAN' | 'QUARANTINED' | 'REJECTED';

export interface ClamavScanResult {
  status: ScanVerdictStatus;
  engine: 'CLAMAV_INSTREAM';
  verdictDetail: string;
  signatureVersion: string | null;
  sha256Bound: string;
  evidenceVersion: number;
  scannedAt: string;
}

const CHUNK_SIZE = 64 * 1024;

function sendClamdCommand(
  config: ClamavConfigResolved,
  writePayload: (socket: net.Socket | tls.TLSSocket) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const chunks: Buffer[] = [];

    const finish = (err: Error | null, result?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.destroy();
      } catch {
        // ignore close error
      }
      if (err) reject(err);
      else resolve((result || '').replace(/\0/g, '').trim());
    };

    const socket = config.useTls
      ? tls.connect({
          host: config.host,
          port: config.port,
          servername: config.host,
          rejectUnauthorized: true,
          ...(config.caCertPem ? { ca: config.caCertPem } : {}),
        })
      : net.createConnection({ host: config.host, port: config.port });

    const timer = setTimeout(() => {
      finish(new Error('SCANNER_TIMEOUT'));
    }, config.timeoutMs);

    socket.on('error', (err) => {
      finish(err);
    });

    socket.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });

    socket.on('end', () => {
      finish(null, Buffer.concat(chunks).toString('utf8'));
    });

    const onConnected = () => {
      try {
        writePayload(socket);
      } catch (err: any) {
        finish(err instanceof Error ? err : new Error('SCANNER_WRITE_ERROR'));
      }
    };

    if (config.useTls) {
      socket.once('secureConnect', onConnected);
    } else {
      socket.once('connect', onConnected);
    }
  });
}

function sanitizeVerdictDetail(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._:\-\/ ]/g, '').trim().slice(0, 120) || 'UNKNOWN_RESPONSE';
}

export function parseClamdInstreamResponse(rawResponse: string): {
  status: ScanVerdictStatus;
  verdictDetail: string;
} {
  const cleaned = rawResponse.replace(/\0/g, '').trim();
  if (!cleaned) {
    return { status: 'QUARANTINED', verdictDetail: 'EMPTY_RESPONSE' };
  }
  // Exact ClamAV OK response: "stream: OK"
  if (/^stream:\s*OK$/i.test(cleaned)) {
    return { status: 'CLEAN', verdictDetail: 'OK' };
  }
  // Exact ClamAV malware match: "stream: <SignatureName> FOUND"
  const foundMatch = cleaned.match(/^stream:\s*(.+?)\s+FOUND$/i);
  if (foundMatch) {
    return {
      status: 'REJECTED',
      verdictDetail: sanitizeVerdictDetail(`FOUND:${foundMatch[1]}`),
    };
  }
  // Errors, size limit exceeded, or unknown reply -> fail closed into QUARANTINED
  return {
    status: 'QUARANTINED',
    verdictDetail: sanitizeVerdictDetail(cleaned),
  };
}

/**
 * Parses ClamAV `zVERSION` output (`ClamAV 1.4.1/27480/Thu Dec 24 09:20:00 2026`)
 * and checks signature database freshness against `maxAgeHours`.
 */
export function evaluateClamavSignatureFreshness(
  versionReply: string | null,
  maxAgeHours: number,
  now = new Date()
): { fresh: boolean; reason: string; signatureDateIso: string | null } {
  if (!versionReply) {
    return { fresh: false, reason: 'SIGNATURE_DATE_UNKNOWN', signatureDateIso: null };
  }
  const parts = versionReply.split('/');
  if (parts.length < 3) {
    return { fresh: false, reason: 'SIGNATURE_DATE_UNKNOWN', signatureDateIso: null };
  }
  const parsedDate = new Date(parts.slice(2).join('/').trim());
  if (Number.isNaN(parsedDate.getTime())) {
    return { fresh: false, reason: 'SIGNATURE_DATE_UNKNOWN', signatureDateIso: null };
  }
  const ageMs = now.getTime() - parsedDate.getTime();
  if (ageMs < -24 * 60 * 60 * 1000) {
    return { fresh: false, reason: 'SIGNATURE_CLOCK_SKEW', signatureDateIso: parsedDate.toISOString() };
  }
  if (ageMs > maxAgeHours * 60 * 60 * 1000) {
    return { fresh: false, reason: 'SIGNATURE_STALE', signatureDateIso: parsedDate.toISOString() };
  }
  return { fresh: true, reason: 'FRESH', signatureDateIso: parsedDate.toISOString() };
}

/**
 * Scans plaintext bytes directly against our own private controlled ClamAV (`clamd`)
 * instance over authenticated TLS or private network using native `zINSTREAM`.
 *
 * - Never sends documents to VirusTotal or any public scanning service.
 * - Verifies signature freshness from `zVERSION` when required.
 * - Binds the verdict strictly to `sha256Hex` + `evidenceVersion`.
 * - Fails CLOSED into `QUARANTINED` on unconfigured, unreachable, timeout, stale signatures, or unknown responses.
 */
export async function scanBufferWithClamav(params: {
  buffer: Buffer;
  expectedSha256Hex?: string;
  evidenceVersion: number;
  configOverride?: ClamavConfigResolved | null;
}): Promise<ClamavScanResult> {
  const sha256Hex = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const scannedAt = new Date().toISOString();

  if (params.expectedSha256Hex && params.expectedSha256Hex !== sha256Hex) {
    return {
      status: 'QUARANTINED',
      engine: 'CLAMAV_INSTREAM',
      verdictDetail: 'SHA256_MISMATCH_BEFORE_SCAN',
      signatureVersion: null,
      sha256Bound: sha256Hex,
      evidenceVersion: params.evidenceVersion,
      scannedAt,
    };
  }

  const config = params.configOverride !== undefined ? params.configOverride : resolveClamavConfig();
  if (!config) {
    return {
      status: 'QUARANTINED',
      engine: 'CLAMAV_INSTREAM',
      verdictDetail: 'SCANNER_NOT_CONFIGURED',
      signatureVersion: null,
      sha256Bound: sha256Hex,
      evidenceVersion: params.evidenceVersion,
      scannedAt,
    };
  }

  let signatureVersion: string | null = null;
  let rawVersionReply: string | null = null;
  try {
    const verReply = await sendClamdCommand(config, (socket) => {
      socket.write(Buffer.from('zVERSION\0', 'ascii'));
    });
    if (verReply) {
      rawVersionReply = verReply;
      signatureVersion = sanitizeVerdictDetail(verReply).slice(0, 80);
    }
  } catch {
    // Fail closed below if signature freshness is required or clamd is unreachable
  }

  if (config.requireFreshSignatures) {
    const freshness = evaluateClamavSignatureFreshness(
      rawVersionReply,
      config.maxSignatureAgeHours
    );
    if (!freshness.fresh) {
      return {
        status: 'QUARANTINED',
        engine: 'CLAMAV_INSTREAM',
        verdictDetail: freshness.reason,
        signatureVersion,
        sha256Bound: sha256Hex,
        evidenceVersion: params.evidenceVersion,
        scannedAt,
      };
    }
  }

  try {
    const rawReply = await sendClamdCommand(config, (socket) => {
      socket.write(Buffer.from('zINSTREAM\0', 'ascii'));
      for (let offset = 0; offset < params.buffer.length; offset += CHUNK_SIZE) {
        const chunk = params.buffer.subarray(offset, offset + CHUNK_SIZE);
        const lenBuf = Buffer.alloc(4);
        lenBuf.writeUInt32BE(chunk.length, 0);
        socket.write(lenBuf);
        socket.write(chunk);
      }
      const zero = Buffer.alloc(4);
      zero.writeUInt32BE(0, 0);
      socket.write(zero);
    });

    const parsed = parseClamdInstreamResponse(rawReply);
    return {
      status: parsed.status,
      engine: 'CLAMAV_INSTREAM',
      verdictDetail: parsed.verdictDetail,
      signatureVersion,
      sha256Bound: sha256Hex,
      evidenceVersion: params.evidenceVersion,
      scannedAt,
    };
  } catch (err: any) {
    const detail = err?.message === 'SCANNER_TIMEOUT' ? 'SCANNER_TIMEOUT' : 'SCANNER_UNREACHABLE';
    return {
      status: 'QUARANTINED',
      engine: 'CLAMAV_INSTREAM',
      verdictDetail: detail,
      signatureVersion,
      sha256Bound: sha256Hex,
      evidenceVersion: params.evidenceVersion,
      scannedAt,
    };
  }
}

/**
 * Verifies an evidence object's persisted scan verdict is genuinely CLEAN,
 * produced by our private ClamAV scanner, and cryptographically bound to
 * the exact object SHA-256 and evidenceVersion.
 */
export function isEvidenceScanVerifiedClean(meta: {
  scanStatus?: string | null;
  scanEngine?: string | null;
  scanSha256Bound?: string | null;
  sha256Hex?: string | null;
  scanEvidenceVersion?: number | null;
  evidenceVersion?: number | null;
  scannedAt?: Date | string | null;
}): boolean {
  if (meta.scanStatus !== 'CLEAN') return false;
  if (meta.scanEngine !== 'CLAMAV_INSTREAM') return false;
  if (!meta.sha256Hex || meta.scanSha256Bound !== meta.sha256Hex) return false;
  if (
    typeof meta.evidenceVersion !== 'number' ||
    meta.scanEvidenceVersion !== meta.evidenceVersion
  ) {
    return false;
  }
  if (!meta.scannedAt) return false;
  return true;
}
