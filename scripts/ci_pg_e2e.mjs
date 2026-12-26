import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { PrismaClient } from '@prisma/client';

/**
 * Real Isolated PostgreSQL HTTP E2E Suite (CI-only, localhost DB, zero secret/OTP/PII logging).
 * Uses direct `node <next-bin>` execution (no npx wrapper) and asserts TCP port closure
 * before restarting to guarantee true cross-process persistence verification.
 */

// This suite is strictly confined to the disposable CI database, never an arbitrary runtime DATABASE_URL.
const ciDb = (() => { try { return new URL(process.env.DATABASE_URL || ''); } catch { return null; } })();
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_REF !== 'refs/heads/staging' ||
    process.env.AHCS_STAGING_MODE !== 'true' || process.env.AHCS_PERSISTENCE_MODE !== 'postgres' ||
    !ciDb || ciDb.protocol !== 'postgresql:' || ciDb.hostname !== '127.0.0.1' ||
    ciDb.port !== '5432' || ciDb.pathname !== '/ahcs_staging_ci') {
  console.error('CI E2E refused: requires the isolated staging Actions database.');
  process.exit(1);
}

const HOST = '127.0.0.1';
const PORT = 3018;
const BASE = `http://${HOST}:${PORT}`;
const NEXT_BIN = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ahcs-ci-e2e-'));

function fail(label) {
  throw new Error(`ASSERTION_FAILED: ${label}`);
}

function check(condition, label) {
  if (!condition) fail(label);
}

function checkEq(actual, expected, label) {
  if (actual !== expected) fail(`${label} (expected=${expected}, actual=${actual})`);
}

function logPass(label) {
  console.log(`PASS: ${label}`);
}

function isPortOpen() {
  return new Promise((resolve) => {
    const sock = net.connect({ host: HOST, port: PORT });
    sock.setTimeout(300);
    sock.once('connect', () => {
      sock.destroy();
      resolve(true);
    });
    sock.once('timeout', () => {
      sock.destroy();
      resolve(false);
    });
    sock.once('error', () => {
      sock.destroy();
      resolve(false);
    });
  });
}

async function waitForServer(timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/v1/auth/me`);
      if (res.status > 0) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  fail('Next.js server did not become ready in time');
}

async function waitForPortClosed(timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!(await isPortOpen())) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  fail(`Port ${PORT} remained open after stopping server`);
}

function startServer() {
  check(fs.existsSync(NEXT_BIN), 'Direct Next.js binary missing');
  const proc = spawn(process.execPath, [NEXT_BIN, 'start', '-H', HOST, '-p', String(PORT)], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: process.env,
  });
  proc.stderr.on('data', () => {
    // Drain stderr without echoing potentially sensitive runtime values
  });
  return proc;
}

async function stopServerAndAssertClosed(proc) {
  if (!proc || proc.exitCode !== null) {
    await waitForPortClosed();
    return;
  }
  await new Promise((resolve) => {
    proc.once('exit', () => resolve());
    proc.kill('SIGTERM');
    setTimeout(() => {
      if (proc.exitCode === null) {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
      resolve();
    }, 4000);
  });
  check(proc.exitCode !== null || proc.killed, 'Server process did not terminate');
  await waitForPortClosed();
}

function extractSessionCookie(res) {
  const setCookies =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [res.headers.get('set-cookie') || ''];
  for (const header of setCookies) {
    const match = header.match(/(ahcs_session=[^;]+)/);
    if (match) return match[1];
  }
  return null;
}

async function postJson(urlPath, body, cookie) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${BASE}${urlPath}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json, res };
}

async function getReq(urlPath, cookie) {
  const headers = cookie ? { Cookie: cookie } : {};
  return fetch(`${BASE}${urlPath}`, { headers });
}

function assertNoPiiKeys(obj) {
  const forbidden = [
    'fullName',
    'memberName',
    'name',
    'phone',
    'mobileNumber',
    'email',
    'dateOfBirth',
    'address',
    'bloodGroup',
  ];
  for (const key of forbidden) {
    check(!(obj && key in obj), `Public verify leaked forbidden key: ${key}`);
  }
}

async function main() {
  const prisma = new PrismaClient();
  check(!(await isPortOpen()), `Port ${PORT} must be closed before test start`);
  let server = startServer();

  try {
    await waitForServer();
    logPass('Direct node Next.js server started in persistent PostgreSQL staging mode');

    // 1. Unauthenticated security gates
    checkEq((await getReq('/api/v1/cards/pdf')).status, 401, 'PDF unauth');
    checkEq((await postJson('/api/v1/cards/revoke', {})).status, 401, 'Revoke unauth');
    checkEq((await postJson('/api/v1/cards/activate', { activationCode: '000000' })).status, 401, 'Activate unauth');
    checkEq((await postJson('/api/v1/cards/replace', { reason: 'LOST' })).status, 401, 'Replace unauth');
    checkEq((await postJson('/api/v1/verification/submit', {})).status, 401, 'Submit unauth');
    checkEq((await getReq('/api/v1/officer/queue')).status, 403, 'Officer queue unauth');
    checkEq((await getReq('/api/v1/admin/stats')).status, 403, 'Admin stats unauth');
    logPass('Unauthenticated API security gates return 401/403');

    // 2. Non-dialable synthetic non-allowlisted OTP denied (no gateway config, no devCode)
    const nonAllow = await postJson('/api/v1/auth/otp/send', { email: 'unlisted.test@ahcs.invalid' });
    checkEq(nonAllow.status, 503, 'Non-allowlisted OTP status');
    check(nonAllow.json?.devCode === undefined, 'Non-allowlisted OTP must not include devCode');
    logPass('Non-allowlisted synthetic email OTP fails closed (503, no test code)');

    // 3. Invalid & unknown public verify
    checkEq((await postJson('/api/v1/verify', { query: 'bad!' })).status, 400, 'Malformed verify');
    checkEq((await postJson('/api/v1/verify', { query: 'AHCS-IN-00000000' })).status, 404, 'Unknown verify');
    logPass('Malformed (400) and unknown (404) public verify inputs handled cleanly');

    // 4. Officer allowlisted OTP login via PostgreSQL
    const offOtp = await postJson('/api/v1/auth/otp/send', { mobileNumber: '+919000000901' });
    checkEq(offOtp.status, 200, 'Officer OTP send');
    check(offOtp.json?.stagingTestMode === true, 'Officer OTP stagingTestMode flag');
    check(/^\d{6}$/.test(String(offOtp.json?.devCode || '')), 'Officer OTP format');

    const offLogin = await postJson('/api/v1/auth/officer/login', {
      mobileNumber: '+919000000901',
      code: offOtp.json.devCode,
      badgeId: 'STG-VO-01',
    });
    checkEq(offLogin.status, 200, 'Officer login');
    const offCookie = extractSessionCookie(offLogin.res);
    check(Boolean(offCookie), 'Officer session cookie present');
    logPass('Allowlisted officer OTP login succeeded with PostgreSQL session');

    // 5. Fetch pending queue
    const qRes = await getReq('/api/v1/officer/queue', offCookie);
    checkEq(qRes.status, 200, 'Officer queue');
    const qJson = await qRes.json();
    checkEq(qJson.queueLength, 1, 'Seeded pending queue length');
    const caseId = qJson.tickets?.[0]?.id;
    check(Boolean(caseId), 'Seeded verification case ID present');
    logPass('Officer queue returned seeded pending verification case (count=1)');

    // 6. Concurrent duplicate approval race (EXACTLY 1 x 200, 1 x 409)
    const [raceA, raceB] = await Promise.all([
      postJson('/api/v1/officer/decision', { verificationRequestId: caseId, decision: 'APPROVE' }, offCookie),
      postJson('/api/v1/officer/decision', { verificationRequestId: caseId, decision: 'APPROVE' }, offCookie),
    ]);
    const sorted = [raceA.status, raceB.status].sort((a, b) => a - b);
    check(sorted[0] === 200 && sorted[1] === 409, `Concurrent approve race expected [200,409], got [${sorted.join(',')}]`);
    const winner = raceA.status === 200 ? raceA.json : raceB.json;
    check(Boolean(winner?.clientId), 'Issued clientId present');
    check(Boolean(winner?.activationCode), 'Issued activationCode present');
    check(Boolean(winner?.qrToken?.token), 'Issued opaque QR token present');
    logPass('Concurrent duplicate approval race enforced atomic [200, 409]');

    // 7. Confirm DB relational invariants & encrypted token storage
    const [cidCount, cardCount, tokenRow] = await Promise.all([
      prisma.clientId.count(),
      prisma.card.count(),
      prisma.cardToken.findFirst(),
    ]);
    checkEq(cidCount, 1, 'DB ClientId count');
    checkEq(cardCount, 1, 'DB Card count');
    check(Boolean(tokenRow?.publicTokenEncrypted), 'DB encrypted token present');
    check(!tokenRow.publicTokenEncrypted.includes(winner.qrToken.token), 'Plaintext QR token must not be stored in DB');
    logPass('DB contains exact 1 ClientId, 1 Card, and encrypted (non-plaintext) CardToken');

    // 8. Applicant allowlisted OTP login + cross-role denial
    const appOtp = await postJson('/api/v1/auth/otp/send', { mobileNumber: '+919000000101' });
    checkEq(appOtp.status, 200, 'Applicant OTP send');
    const appLogin = await postJson('/api/v1/auth/otp/verify', {
      mobileNumber: '+919000000101',
      code: appOtp.json.devCode,
    });
    checkEq(appLogin.status, 200, 'Applicant OTP verify');
    const appCookie = extractSessionCookie(appLogin.res);
    check(Boolean(appCookie), 'Applicant session cookie present');

    checkEq((await getReq('/api/v1/officer/queue', appCookie)).status, 403, 'Applicant -> officer queue');
    checkEq((await getReq('/api/v1/cards/pdf', appCookie)).status, 403, 'PDF before activation');
    const preVer = await postJson('/api/v1/verify', { query: winner.clientId });
    checkEq(preVer.status, 200, 'Pre-activation verify status');
    checkEq(preVer.json?.status, 'INACTIVE', 'Pre-activation verify label');
    logPass('Cross-role officer access denied (403) and pre-activation PDF blocked (403)');

    // 9. Activate card
    const actRes = await postJson('/api/v1/cards/activate', { activationCode: winner.activationCode }, appCookie);
    checkEq(actRes.status, 200, 'Card activate');
    checkEq(actRes.json?.card?.status, 'ACTIVE', 'Activated card status');
    logPass('Card activated in PostgreSQL (status=ACTIVE)');

    // 10. Download real personalized CR80 PDF & verify dimensions
    const pdfRes = await getReq('/api/v1/cards/pdf', appCookie);
    checkEq(pdfRes.status, 200, 'PDF download status');
    check(/application\/pdf/i.test(pdfRes.headers.get('content-type') || ''), 'PDF content-type');
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    const pdfPath = path.join(TMP_DIR, 'card.pdf');
    fs.writeFileSync(pdfPath, pdfBytes);

    const pdfDoc = await PDFDocument.load(pdfBytes);
    checkEq(pdfDoc.getPageCount(), 2, 'PDF page count');
    const ptToMm = 25.4 / 72;
    for (const page of pdfDoc.getPages()) {
      const { width, height } = page.getSize();
      check(Math.abs(width * ptToMm - 85.6) < 0.5, 'CR80 width tolerance');
      check(Math.abs(height * ptToMm - 53.98) < 0.5, 'CR80 height tolerance');
    }
    logPass('Personalized CR80 PDF downloaded (2 pages, exact 85.60 x 53.98 mm)');

    // 11. REAL QR DECODE from rendered PDF Page 1
    const pngPrefix = path.join(TMP_DIR, 'card-page');
    execFileSync('pdftoppm', ['-png', '-r', '300', '-f', '1', '-l', '1', pdfPath, pngPrefix]);
    const pngFile = fs.readdirSync(TMP_DIR).find((f) => f.startsWith('card-page') && f.endsWith('.png'));
    check(Boolean(pngFile), 'Rendered PDF PNG present');
    const decodedUrl = execFileSync('zbarimg', ['--raw', '--quiet', path.join(TMP_DIR, pngFile)], {
      encoding: 'utf-8',
    }).trim();
    check(decodedUrl.includes('/verify?token='), 'Decoded QR must contain /verify?token=');
    const qrTokenFromPdf = new URL(decodedUrl).searchParams.get('token');
    check(Boolean(qrTokenFromPdf && qrTokenFromPdf.length >= 32), 'Decoded QR token length');
    check(qrTokenFromPdf === winner.qrToken.token, 'Decoded PDF QR matches issued opaque token');
    logPass('Real QR code decoded from rendered PDF image and matches issued opaque token');

    // 12. Verify decoded QR token returns status-only ACTIVE (zero PII)
    const verActive = await postJson('/api/v1/verify', { query: qrTokenFromPdf });
    checkEq(verActive.status, 200, 'Active QR verify status');
    check(verActive.json?.valid === true, 'Active QR valid=true');
    checkEq(verActive.json?.status, 'ACTIVE', 'Active QR status=ACTIVE');
    assertNoPiiKeys(verActive.json);
    logPass('Public verify on decoded PDF QR returned ACTIVE with zero PII keys');

    // 13. Stop process, ASSERT port closed, restart WITHOUT reseeding -> verify persistence!
    await stopServerAndAssertClosed(server);
    logPass(`Stopped server and confirmed port ${PORT} closed`);

    server = startServer();
    await waitForServer();

    const meAfter = await getReq('/api/v1/auth/me', appCookie);
    checkEq(meAfter.status, 200, 'Post-restart /auth/me');
    const meJson = await meAfter.json();
    check(meJson.authenticated === true, 'Post-restart session authenticated');
    checkEq(meJson.persistenceMode, 'postgresql', 'Post-restart persistenceMode');
    check(meJson.clientId?.clientId === winner.clientId, 'Post-restart ClientId persisted');
    checkEq(meJson.card?.status, 'ACTIVE', 'Post-restart card ACTIVE');

    const verAfterRestart = await postJson('/api/v1/verify', { query: qrTokenFromPdf });
    checkEq(verAfterRestart.status, 200, 'Post-restart QR verify status');
    check(verAfterRestart.json?.valid === true, 'Post-restart QR valid=true');
    checkEq(verAfterRestart.json?.status, 'ACTIVE', 'Post-restart QR status=ACTIVE');
    logPass('Session, ClientId, ACTIVE card, and QR verify persisted across verified full restart without reseed');

    // 14. Cross-account PDF denial
    checkEq((await getReq('/api/v1/cards/pdf?cardId=crd_non_owner_test', appCookie)).status, 403, 'Cross-account PDF');
    logPass('Cross-account card PDF request denied (403)');

    // 15. Revoke card -> decoded QR immediately flips to REVOKED -> PDF blocked
    const revRes = await postJson('/api/v1/cards/revoke', { reason: 'CI_REVOKE_TEST' }, appCookie);
    checkEq(revRes.status, 200, 'Card revoke');
    checkEq(revRes.json?.card?.status, 'REVOKED', 'Revoked card status');

    const verRevoked = await postJson('/api/v1/verify', { query: qrTokenFromPdf });
    checkEq(verRevoked.status, 200, 'Revoked QR verify status');
    check(verRevoked.json?.valid === false, 'Revoked QR valid=false');
    checkEq(verRevoked.json?.status, 'REVOKED', 'Revoked QR status=REVOKED');
    assertNoPiiKeys(verRevoked.json);

    checkEq((await getReq('/api/v1/cards/pdf', appCookie)).status, 403, 'PDF after revoke');
    logPass('Card revoked: decoded PDF QR flipped to REVOKED (200) and PDF export denied (403)');

    console.log('\nALL REAL POSTGRESQL E2E ASSERTIONS PASSED.');
  } finally {
    await stopServerAndAssertClosed(server).catch(() => {});
    await prisma.$disconnect();
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  // Print only sanitized error code/message label — never raw tokens, cookies, or OTPs
  const msg = String(err?.message || 'Unexpected error').slice(0, 180);
  console.error('CI E2E FAILED:', msg);
  process.exit(1);
});

