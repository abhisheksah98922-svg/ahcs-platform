import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { PrismaClient } from '@prisma/client';

/**
 * Phase 2 Feature-Only Real PostgreSQL KYC E2E Script (CI-only, localhost DB, zero secret/OTP/PII logs).
 * Verifies:
 *  - Unauth gates + consent-first upload rejection + non-allowlisted OTP denial
 *  - Real encrypted synthetic PNG/PDF upload (scanStatus=PENDING_SCANNER_UNCONFIGURED)
 *  - Reviewer A vs Reviewer B strict assignment isolation:
 *      * Unassigned queue hides PII & evidence URLs
 *      * Concurrent CLAIM race yields exact [200, 403/409]
 *      * Second officer cannot view Reviewer A's evidence or decide Reviewer A's case (403)
 *  - Resubmission -> resubmit -> Reviewer A approve -> Client ID + Card v1
 *  - Activate -> CR80 PDF -> REAL QR decode (pdftoppm + zbarimg) -> status-only verify
 *  - Full app restart with port-closure check and zero reseed -> persistence verified
 *  - Revoke -> decoded QR flips to REVOKED -> PDF denied (403)
 */

const HOST = '127.0.0.1';
const PORT = 3022;
const BASE = `http://${HOST}:${PORT}`;
const NEXT_BIN = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ahcs-kyc-ci-'));

const VALID_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 0x22),
]);
const VALID_PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 0x33)]);

function assertIsolatedCiEnvironment() {
  check(process.env.CI === 'true', 'scripts/ci_kyc_e2e.mjs must run inside CI (CI=true)');
  const dbUrl = process.env.DATABASE_URL?.trim() || '';
  check(Boolean(dbUrl), 'DATABASE_URL required');
  const parsed = new URL(dbUrl);
  const host = parsed.hostname.toLowerCase();
  const dbName = (parsed.pathname || '').replace(/^\//, '').toLowerCase();
  check(host === '127.0.0.1' || host === 'localhost' || host === '::1', 'Refusing non-localhost DATABASE_URL');
  check(dbName.includes('staging_ci') || dbName.includes('test'), 'Refusing non-disposable database name');
}

const check = (cond, label) => { if (!cond) throw new Error(`ASSERTION_FAILED: ${label}`); };
const checkEq = (a, b, label) => check(a === b, `${label} (expected=${b}, actual=${a})`);
const logPass = (label) => console.log(`PASS: ${label}`);

function isPortOpen() {
  return new Promise((resolve) => {
    const s = net.connect({ host: HOST, port: PORT });
    s.setTimeout(300);
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('timeout', () => { s.destroy(); resolve(false); });
    s.once('error', () => { s.destroy(); resolve(false); });
  });
}

async function waitForServer(ms = 25000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try { const r = await fetch(`${BASE}/api/v1/auth/me`); if (r.status > 0) return; } catch {}
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error('ASSERTION_FAILED: Next.js server did not start');
}

async function waitForPortClosed(ms = 10000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (!(await isPortOpen())) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`ASSERTION_FAILED: Port ${PORT} remained open`);
}

function startServer() {
  check(fs.existsSync(NEXT_BIN), 'Next binary missing');
  const p = spawn(process.execPath, [NEXT_BIN, 'start', '-H', HOST, '-p', String(PORT)], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: process.env,
  });
  p.stderr.on('data', () => {});
  return p;
}

async function stopServer(p) {
  if (!p || p.exitCode !== null) { await waitForPortClosed(); return; }
  await new Promise((resolve) => {
    p.once('exit', resolve);
    p.kill('SIGTERM');
    setTimeout(() => { if (p.exitCode === null) { try { p.kill('SIGKILL'); } catch {} } resolve(); }, 4000);
  });
  await waitForPortClosed();
}

function cookieFrom(res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  for (const h of list) {
    const m = h.match(/(ahcs_session=[^;]+)/);
    if (m) return m[1];
  }
  return null;
}

async function postJson(urlPath, body, cookie) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${BASE}${urlPath}`, { method: 'POST', headers, body: JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json, res };
}

async function getReq(urlPath, cookie) {
  return fetch(`${BASE}${urlPath}`, { headers: cookie ? { Cookie: cookie } : {} });
}

async function uploadFile(purpose, buf, mime, filename, cookie) {
  const fd = new FormData();
  fd.append('purpose', purpose);
  fd.append('file', new Blob([buf], { type: mime }), filename);
  const res = await fetch(`${BASE}/api/v1/kyc/upload`, {
    method: 'POST',
    headers: { Cookie: cookie },
    body: fd,
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}

async function loginOfficer(mobile, badgeId) {
  const otp = await postJson('/api/v1/auth/otp/send', { mobileNumber: mobile });
  checkEq(otp.status, 200, `Officer OTP send ${badgeId}`);
  const login = await postJson('/api/v1/auth/officer/login', { mobileNumber: mobile, code: otp.json.devCode, badgeId });
  checkEq(login.status, 200, `Officer login ${badgeId}`);
  const cookie = cookieFrom(login.res);
  check(Boolean(cookie), `Officer cookie ${badgeId}`);
  return { cookie, userId: login.json.user.id };
}

async function main() {
  assertIsolatedCiEnvironment();
  const prisma = new PrismaClient();
  check(!(await isPortOpen()), `Port ${PORT} must be closed initially`);
  let server = startServer();

  try {
    await waitForServer();
    logPass('Started direct node Next.js server (Phase 2 KYC CI)');

    // 1. Login applicant + save adult profile
    const appOtp = await postJson('/api/v1/auth/otp/send', { mobileNumber: '+919000000101' });
    checkEq(appOtp.status, 200, 'Applicant OTP send');
    const appLogin = await postJson('/api/v1/auth/otp/verify', { mobileNumber: '+919000000101', code: appOtp.json.devCode });
    checkEq(appLogin.status, 200, 'Applicant login');
    const appCookie = cookieFrom(appLogin.res);
    const appUserId = appLogin.json.user.id;
    check(Boolean(appCookie && appUserId), 'Applicant cookie/user');

    const prof = await postJson('/api/v1/kyc/draft', {
      step: 'PROFILE',
      fullName: 'Aarav Synthetic Citizen',
      dateOfBirth: '1993-07-10',
      city: 'Bengaluru',
      state: 'Karnataka',
    }, appCookie);
    checkEq(prof.status, 200, 'Profile saved');

    // 2. Consent-first MUST block upload before consent!
    const preConsentDoc = await uploadFile('IDENTITY_DOC', VALID_PDF, 'application/pdf', 'doc.pdf', appCookie);
    checkEq(preConsentDoc.status, 400, 'Doc upload without consent blocked');
    const preConsentPhoto = await uploadFile('PORTRAIT_PHOTO', VALID_PNG, 'image/png', 'p.png', appCookie);
    checkEq(preConsentPhoto.status, 400, 'Photo upload without consent blocked');
    logPass('Consent-first server-side gate blocked doc & photo upload before consent');

    // 3. Grant affirmative consent -> upload forged MIME rejected -> valid encrypted upload succeeds
    const cRes = await postJson('/api/v1/kyc/draft', {
      step: 'CONSENT',
      consentIdentityVerif: true,
      consentPhoto: true,
      consentOptionalComms: false,
      language: 'en',
    }, appCookie);
    checkEq(cRes.status, 200, 'Consent saved');

    const forged = await uploadFile('PORTRAIT_PHOTO', VALID_PDF, 'image/jpeg', 'fake.jpg', appCookie);
    checkEq(forged.status, 400, 'Forged MIME rejected');

    const docMeta = await postJson('/api/v1/kyc/draft', { step: 'DOCUMENT_META', category: 'PASSPORT', docNumber: 'Z9876543' }, appCookie);
    checkEq(docMeta.status, 200, 'Passport meta saved');
    const docUp = await uploadFile('IDENTITY_DOC', VALID_PDF, 'application/pdf', 'doc.pdf', appCookie);
    checkEq(docUp.status, 200, 'Doc upload');
    checkEq(docUp.json?.draft?.documentScanStatus, 'PENDING_SCANNER_UNCONFIGURED', 'Never fake CLEAN scan status');
    const phtUp = await uploadFile('PORTRAIT_PHOTO', VALID_PNG, 'image/png', 'p.png', appCookie);
    checkEq(phtUp.status, 200, 'Photo upload');
    const submit1 = await postJson('/api/v1/kyc/submit', { consentIdentityVerif: true, consentPhoto: true, consentOptionalComms: false }, appCookie);
    checkEq(submit1.status, 200, 'Initial KYC submit');
    logPass('Encrypted synthetic uploads stored unscanned and application submitted');

    // 4. Two reviewers: verify unassigned summary hides PII & evidence URLs
    const revA = await loginOfficer('+919000000901', 'STG-VO-01');
    const revB = await loginOfficer('+919000000902', 'STG-VO-02');
    const qUnassigned = await (await getReq('/api/v1/kyc/officer/queue', revA.cookie)).json();
    const itemUn = qUnassigned.items.find((x) => x.userId === appUserId);
    check(Boolean(itemUn && itemUn.assignedToMe === false), 'Unassigned case visible in summary');
    check(itemUn.fullName === null && itemUn.documentPreviewUrl === null, 'Unassigned summary hides PII & evidence URLs');
    logPass('Unassigned reviewer queue exposes minimum summary only');

    // 5. Concurrent CLAIM race between Reviewer A & Reviewer B -> exactly ONE wins!
    const [claimA, claimB] = await Promise.all([
      postJson('/api/v1/kyc/officer/review', { applicantUserId: appUserId, decision: 'CLAIM' }, revA.cookie),
      postJson('/api/v1/kyc/officer/review', { applicantUserId: appUserId, decision: 'CLAIM' }, revB.cookie),
    ]);
    const winnerRev = claimA.status === 200 ? revA : revB;
    const loserRev = claimA.status === 200 ? revB : revA;
    check(claimA.status === 200 || claimB.status === 200, 'Exactly one reviewer claimed');
    const loserStatus = claimA.status === 200 ? claimB.status : claimA.status;
    check(loserStatus === 403 || loserStatus === 409, `Second reviewer claim expected exact 403 or 409, got ${loserStatus}`);

    // Winner sees evidence URL; actually retrieve winner evidence (200 + PNG/PDF magic bytes)!
    const winnerQ = await (await getReq('/api/v1/kyc/officer/queue', winnerRev.cookie)).json();
    const winnerItem = winnerQ.items.find((x) => x.userId === appUserId);
    check(Boolean(winnerItem?.documentPreviewUrl && winnerItem?.photoPreviewUrl), 'Assigned reviewer received signed evidence URLs');
    const priorSignedDocUrl = winnerItem.documentPreviewUrl;
    const priorSignedPhotoUrl = winnerItem.photoPreviewUrl;

    const winDocRes = await getReq(priorSignedDocUrl, winnerRev.cookie);
    checkEq(winDocRes.status, 200, 'Assigned reviewer fetched signed PDF evidence');
    const winDocBuf = Buffer.from(await winDocRes.arrayBuffer());
    check(winDocBuf.subarray(0, 5).toString('utf-8') === '%PDF-', 'Retrieved doc matches PDF signature');

    const winPhotoRes = await getReq(priorSignedPhotoUrl, winnerRev.cookie);
    checkEq(winPhotoRes.status, 200, 'Assigned reviewer fetched signed PNG evidence');
    const winPhotoBuf = Buffer.from(await winPhotoRes.arrayBuffer());
    check(winPhotoBuf[0] === 0x89 && winPhotoBuf[1] === 0x50, 'Retrieved photo matches PNG signature');

    // Unsigned reviewer request MUST be denied (403)
    const unsignedDocPath = priorSignedDocUrl.split('?')[0];
    checkEq((await getReq(unsignedDocPath, winnerRev.cookie)).status, 403, 'Reviewer request without signed token denied');

    // Other reviewer sees NOTHING and gets 403 on evidence/decision!
    const loserQ = await (await getReq('/api/v1/kyc/officer/queue', loserRev.cookie)).json();
    check(!loserQ.items.some((x) => x.userId === appUserId), 'Other reviewer cannot see claimed case');
    checkEq((await getReq(priorSignedDocUrl, loserRev.cookie)).status, 403, 'Other reviewer blocked from winner signed evidence URL');
    checkEq((await postJson('/api/v1/kyc/officer/review', { applicantUserId: appUserId, decision: 'REJECT', reason: 'hijack' }, loserRev.cookie)).status, 403, 'Other reviewer blocked from deciding');
    logPass('Reviewer A/B isolation verified (atomic claim, queue hiding, signed token required, actual evidence fetch, 403 denial)');

    // 6. Resubmission -> prior signed token MUST be rejected (403)! -> Resubmit -> Re-claim -> Approve
    const resubReq = await postJson('/api/v1/kyc/officer/review', {
      applicantUserId: appUserId,
      decision: 'RESUBMISSION_REQUIRED',
      reason: 'Synthetic test resubmission check.',
    }, winnerRev.cookie);
    checkEq(resubReq.status, 200, 'Resubmission requested');
    const resubmit = await postJson('/api/v1/kyc/submit', { consentIdentityVerif: true, consentPhoto: true, consentOptionalComms: false }, appCookie);
    checkEq(resubmit.status, 200, 'Applicant resubmitted');
    checkEq((await getReq(priorSignedDocUrl, winnerRev.cookie)).status, 403, 'Prior signed token invalidated after resubmission');
    checkEq((await postJson('/api/v1/kyc/officer/review', { applicantUserId: appUserId, decision: 'CLAIM' }, winnerRev.cookie)).status, 200, 'Re-claimed');
    checkEq((await getReq(priorSignedDocUrl, winnerRev.cookie)).status, 403, 'Prior signed token remains invalid even after re-claim');
    const approved = await postJson('/api/v1/kyc/officer/review', { applicantUserId: appUserId, decision: 'APPROVE', reason: 'Synthetic review approved.' }, winnerRev.cookie);
    checkEq(approved.status, 200, 'Reviewer approved');
    check(Boolean(approved.json?.clientId && approved.json?.activationCode), 'Issued Client ID + activation code');
    logPass('Resubmission -> re-claim -> human approval -> Client ID & card v1 issued');

    // 7. Activate -> PDF -> Real QR decode -> Restart persistence -> Revoke
    const act = await postJson('/api/v1/cards/activate', { activationCode: approved.json.activationCode }, appCookie);
    checkEq(act.status, 200, 'Card activated');
    const pdfRes = await getReq('/api/v1/cards/pdf', appCookie);
    checkEq(pdfRes.status, 200, 'CR80 PDF downloaded');
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    const pdfPath = path.join(TMP_DIR, 'kyc-card.pdf');
    fs.writeFileSync(pdfPath, pdfBytes);
    const pdfDoc = await PDFDocument.load(pdfBytes);
    checkEq(pdfDoc.getPageCount(), 2, 'PDF 2 pages');

    const pngPrefix = path.join(TMP_DIR, 'kyc-page');
    execFileSync('pdftoppm', ['-png', '-r', '300', '-f', '1', '-l', '1', pdfPath, pngPrefix]);
    const pngFile = fs.readdirSync(TMP_DIR).find((f) => f.startsWith('kyc-page') && f.endsWith('.png'));
    const decodedUrl = execFileSync('zbarimg', ['--raw', '--quiet', path.join(TMP_DIR, pngFile)], { encoding: 'utf-8' }).trim();
    const token = new URL(decodedUrl).searchParams.get('token');
    check(Boolean(token && token.length >= 32), 'Decoded PDF QR token valid');

    await stopServer(server);
    server = startServer();
    await waitForServer();

    const verPersist = await postJson('/api/v1/verify', { query: token });
    checkEq(verPersist.status, 200, 'Post-restart verify');
    checkEq(verPersist.json?.status, 'ACTIVE', 'Post-restart ACTIVE');
    logPass('Decoded PDF QR persisted across full restart without reseed');

    const rev = await postJson('/api/v1/cards/revoke', { reason: 'CI_KYC_REVOKE' }, appCookie);
    checkEq(rev.status, 200, 'Revoke');
    const verRev = await postJson('/api/v1/verify', { query: token });
    checkEq(verRev.status, 200, 'Verify revoked');
    checkEq(verRev.json?.status, 'REVOKED', 'REVOKED status');
    checkEq((await getReq('/api/v1/cards/pdf', appCookie)).status, 403, 'PDF blocked after revoke');
    logPass('Revoke flipped decoded QR to REVOKED and blocked PDF export');

    console.log('\nALL PHASE 2 KYC POSTGRESQL E2E ASSERTIONS PASSED.');
  } finally {
    await stopServer(server).catch(() => {});
    await prisma.$disconnect();
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('KYC CI E2E FAILED:', String(err?.message || 'Unexpected error').slice(0, 180));
  process.exit(1);
});
