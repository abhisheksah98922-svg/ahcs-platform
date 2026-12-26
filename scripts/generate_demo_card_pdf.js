// Generates a crisp, Board-08-faithful CR80 landscape (85.60 x 53.98 mm)
// clearly labeled DEMO sample Health Card PDF with ZERO real personal/medical data,
// ZERO chip/NFC/barcode claims, and a non-functional SAMPLE QR placeholder.
const fs = require('fs');
const path = require('path');
const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');

const MM_TO_PT = 72 / 25.4;
const CARD_W = 85.6 * MM_TO_PT;  // 242.65 pt
const CARD_H = 53.98 * MM_TO_PT; // 153.01 pt

const NAVY = rgb(11 / 255, 35 / 255, 66 / 255);    // #0B2342
const TEAL = rgb(0 / 255, 179 / 255, 143 / 255);   // #00B38F
const CYAN = rgb(54 / 255, 197 / 255, 216 / 255);  // #36C5D8
const MINT = rgb(230 / 255, 247 / 255, 242 / 255); // #E6F7F2
const MINT_BORDER = rgb(190 / 255, 233 / 255, 220 / 255);
const SLATE = rgb(100 / 255, 116 / 255, 139 / 255);
const AMBER_BG = rgb(254 / 255, 243 / 255, 199 / 255);
const AMBER_TXT = rgb(146 / 255, 64 / 255, 14 / 255);
const WHITE = rgb(1, 1, 1);
const LIGHT_GRAY = rgb(241 / 255, 245 / 255, 249 / 255);

function drawSampleQr(page, x, y, size, fontBold) {
  page.drawRectangle({
    x, y, width: size, height: size,
    color: WHITE,
    borderColor: rgb(203 / 255, 213 / 255, 225 / 255),
    borderWidth: 0.6,
  });
  const cells = [
    1,1,1,1,1,0,1,0,1,1,1,1,1,
    1,0,0,0,1,0,0,1,1,0,0,0,1,
    1,0,1,0,1,0,1,0,1,0,1,0,1,
    1,0,0,0,1,0,1,1,1,0,0,0,1,
    1,1,1,1,1,0,1,0,1,1,1,1,1,
    0,0,0,0,0,0,1,0,0,0,0,0,0,
    1,0,1,1,0,1,0,1,1,0,1,1,0,
    0,1,0,0,1,0,1,0,0,1,0,0,1,
    1,1,1,1,1,0,1,1,0,1,0,1,1,
    1,0,0,0,1,0,0,1,1,0,1,0,0,
    1,0,1,0,1,0,1,0,0,1,0,1,1,
    1,0,0,0,1,0,1,1,1,0,1,0,0,
    1,1,1,1,1,0,0,1,0,1,1,1,1,
  ];
  const pad = 2.5;
  const cellSize = (size - pad * 2) / 13;
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    const col = i % 13;
    const row = Math.floor(i / 13);
    page.drawRectangle({
      x: x + pad + col * cellSize,
      y: y + size - pad - (row + 1) * cellSize,
      width: cellSize * 0.92,
      height: cellSize * 0.92,
      color: NAVY,
    });
  }
  // Explicit SAMPLE overlay so nobody mistakes it for a working token
  page.drawRectangle({
    x: x + 2, y: y + size / 2 - 4, width: size - 4, height: 8,
    color: WHITE,
    borderColor: NAVY,
    borderWidth: 0.35,
  });
  page.drawText('SAMPLE', {
    x: x + size / 2 - 10.5,
    y: y + size / 2 - 1.8,
    size: 5,
    font: fontBold,
    color: NAVY,
  });
}

function drawShieldLogo(page, x, y, scale, inverted) {
  const s = scale;
  const bg = inverted ? WHITE : NAVY;
  const fg = inverted ? NAVY : WHITE;
  // Shield body
  page.drawRectangle({ x: x + 1 * s, y: y + 1 * s, width: 14 * s, height: 15 * s, color: bg });
  // Cross
  page.drawRectangle({ x: x + 6.5 * s, y: y + 3.5 * s, width: 3 * s, height: 10 * s, color: fg });
  page.drawRectangle({ x: x + 3 * s, y: y + 7 * s, width: 10 * s, height: 3 * s, color: fg });
  // Teal digital squares
  page.drawRectangle({ x: x + 12.2 * s, y: y + 14 * s, width: 3.6 * s, height: 3.6 * s, color: TEAL });
  page.drawRectangle({ x: x + 16.5 * s, y: y + 16.2 * s, width: 2.8 * s, height: 2.8 * s, color: CYAN });
}

async function generate() {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('AHCS Smart Health Card — Sample DEMO (CR80)');
  pdfDoc.setSubject('Illustrative CR80 layout sample with fictional data only');
  pdfDoc.setCreator('AHCS — Advanced Health Care System');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // ---------------- PAGE 1: FRONT (DEMO) ----------------
  const front = pdfDoc.addPage([CARD_W, CARD_H]);
  front.drawRectangle({ x: 0, y: 0, width: CARD_W, height: CARD_H, color: WHITE });

  // Top-right soft mint accent
  front.drawRectangle({ x: CARD_W - 86, y: CARD_H - 36, width: 86, height: 36, color: MINT });

  // Bottom teal & navy ribbons (clean flat geometric matching Board 08)
  front.drawRectangle({ x: 0, y: 0, width: CARD_W, height: 22, color: NAVY });
  front.drawRectangle({ x: 0, y: 20, width: CARD_W, height: 5.5, color: TEAL });
  front.drawRectangle({ x: CARD_W - 72, y: 25, width: 72, height: 5, color: MINT });

  // Logo + Wordmark
  drawShieldLogo(front, 14, CARD_H - 34, 1.15, false);
  front.drawText('AHCS', { x: 40, y: CARD_H - 25, size: 15, font: fontBold, color: NAVY });
  front.drawText('Advanced Health Care System', { x: 40, y: CARD_H - 33, size: 5.8, font: fontRegular, color: SLATE });

  // Right header + DEMO pill
  front.drawText('Private Health ID', { x: CARD_W - 75, y: CARD_H - 18, size: 7.2, font: fontBold, color: NAVY });
  front.drawRectangle({
    x: CARD_W - 49, y: CARD_H - 31, width: 35, height: 10,
    color: AMBER_BG, borderColor: rgb(252 / 255, 211 / 255, 77 / 255), borderWidth: 0.6,
  });
  front.drawText('DEMO', { x: CARD_W - 41, y: CARD_H - 28, size: 6.2, font: fontBold, color: AMBER_TXT });

  // Fictional Member Portrait Placeholder (no personal photo)
  front.drawRectangle({
    x: 15, y: 44, width: 42, height: 54,
    color: LIGHT_GRAY, borderColor: MINT_BORDER, borderWidth: 1.2,
  });
  front.drawCircle({ x: 36, y: 79, size: 7.5, color: TEAL });
  front.drawRectangle({ x: 25, y: 55, width: 22, height: 14, color: NAVY });
  front.drawText('DEMO', { x: 28, y: 47.5, size: 4.6, font: fontBold, color: SLATE });

  // Identity Fields (100% synthetic, zero health or contact fields)
  front.drawText('AHCS ID (DEMO)', { x: 67, y: 92, size: 5.5, font: fontBold, color: SLATE });
  front.drawText('DEMO-0000-0001', { x: 67, y: 80, size: 10, font: fontBold, color: NAVY });

  front.drawText('MEMBER NAME (DEMO)', { x: 67, y: 67, size: 5.5, font: fontBold, color: SLATE });
  front.drawText('Sample Member', { x: 67, y: 56, size: 9.5, font: fontBold, color: NAVY });

  front.drawText('STATUS: SAMPLE ONLY · NOT ISSUED', { x: 67, y: 44, size: 4.8, font: fontBold, color: TEAL });

  // Non-functional sample QR
  drawSampleQr(front, CARD_W - 56, 48, 42, fontBold);

  // Subtle diagonal watermark
  front.drawText('SAMPLE DEMO — NOT A VALID ID', {
    x: 42, y: 31, size: 6.5, font: fontBold, color: rgb(203 / 255, 213 / 255, 225 / 255),
  });

  // Bottom Navy Footer Strip
  front.drawText('Private Health ID  ·  Not a government or insurance card', {
    x: 14, y: 8, size: 6, font: fontBold, color: WHITE,
  });
  front.drawText('ahcs.in', {
    x: CARD_W - 36, y: 8, size: 6, font: fontRegular, color: CYAN,
  });

  // ---------------- PAGE 2: BACK (DEMO) ----------------
  const back = pdfDoc.addPage([CARD_W, CARD_H]);
  back.drawRectangle({ x: 0, y: 0, width: CARD_W, height: CARD_H, color: WHITE });

  // Top Navy Header Bar
  back.drawRectangle({ x: 0, y: CARD_H - 28, width: CARD_W, height: 28, color: NAVY });
  drawShieldLogo(back, 14, CARD_H - 24, 0.9, true);
  back.drawText('AHCS  |  Private Health ID (DEMO)', {
    x: 36, y: CARD_H - 17, size: 8.5, font: fontBold, color: WHITE,
  });
  back.drawRectangle({
    x: CARD_W - 48, y: CARD_H - 20, width: 34, height: 11,
    color: AMBER_BG,
  });
  back.drawText('DEMO', { x: CARD_W - 40, y: CARD_H - 17, size: 6.2, font: fontBold, color: AMBER_TXT });

  // Instructions (ZERO health data, ZERO contact phone, ZERO NFC/chip claim)
  back.drawText('How to use this card (Illustrative Sample)', {
    x: 14, y: CARD_H - 46, size: 7.8, font: fontBold, color: NAVY,
  });

  const bullets = [
    'Present at participating AHCS care facilities.',
    'Public verify returns card status only (no health data).',
    'Emergency access requires verified responder sign-in.',
    'In a medical emergency, call 108 or 112 immediately.',
  ];
  let by = CARD_H - 61;
  for (const line of bullets) {
    back.drawCircle({ x: 17, y: by + 2.0, size: 1.4, color: TEAL });
    back.drawText(line, { x: 22, y: by, size: 5.5, font: fontRegular, color: NAVY });
    by -= 13;
  }

  back.drawText('Sample layout only. Actual QR tokens are issued exclusively', {
    x: 14, y: 40, size: 5.2, font: fontRegular, color: SLATE,
  });
  back.drawText('after authorized officer verification and member approval.', {
    x: 14, y: 32, size: 5.2, font: fontRegular, color: SLATE,
  });

  // Non-functional Sample QR on Back
  drawSampleQr(back, CARD_W - 60, 48, 46, fontBold);

  // Bottom Mint Disclaimer Strip
  back.drawRectangle({
    x: 0, y: 0, width: CARD_W, height: 22,
    color: MINT, borderColor: MINT_BORDER, borderWidth: 0.5,
  });
  back.drawText('Not a government or insurance card. Verify status at ahcs.in/verify', {
    x: 20, y: 8.5, size: 6, font: fontBold, color: NAVY,
  });

  const outPath = path.join('E:', 'antigraviti healt', 'public', 'downloads', 'ahcs_smart_card_cr80.pdf');
  const bytes = await pdfDoc.save();
  fs.writeFileSync(outPath, bytes);
  console.log(`Generated CR80 DEMO PDF: ${outPath} (${bytes.length} bytes, ${pdfDoc.getPageCount()} pages, ${CARD_W.toFixed(2)}x${CARD_H.toFixed(2)} pt)`);
}

generate().catch((err) => {
  console.error(err);
  process.exit(1);
});
