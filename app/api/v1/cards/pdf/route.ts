import { NextRequest, NextResponse } from 'next/server';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgGetCardForOwnerPdf, pgLogAudit } from '@/lib/db/pg-workflow';

export const dynamic = 'force-dynamic';

// Exact ISO/IEC 7810 ID-1 (CR80) Landscape: 85.60 mm x 53.98 mm
const MM_TO_PT = 72 / 25.4;
const CARD_W = 85.6 * MM_TO_PT; // ~242.65 pt
const CARD_H = 53.98 * MM_TO_PT; // ~153.01 pt

const NAVY = rgb(11 / 255, 35 / 255, 66 / 255); // #0B2342
const TEAL = rgb(0 / 255, 179 / 255, 143 / 255); // #00B38F
const MINT = rgb(230 / 255, 247 / 255, 242 / 255); // #E6F7F2
const MINT_BORDER = rgb(190 / 255, 233 / 255, 220 / 255); // #BEE9DC
const SLATE = rgb(100 / 255, 116 / 255, 139 / 255); // #64748B
const DARK_SLATE = rgb(51 / 255, 78 / 255, 104 / 255); // #334E68
const WHITE = rgb(1, 1, 1);

function getInitials(name: string): string {
  const cleaned = name.replace(/\([^)]*\)/g, ' ').replace(/[^a-zA-Z\s]/g, ' ');
  const parts = cleaned.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ID';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function fitText(text: string, font: any, maxWidth: number, startSize: number, minSize = 5.4): { text: string; size: number } {
  let size = startSize;
  while (size > minSize && font.widthOfTextAtSize(text, size) > maxWidth) {
    size -= 0.4;
  }
  if (font.widthOfTextAtSize(text, size) <= maxWidth) {
    return { text, size };
  }
  let truncated = text;
  while (truncated.length > 3 && font.widthOfTextAtSize(truncated + '...', size) > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return { text: truncated.trim() + '...', size };
}

function drawShieldMark(page: any, x: number, y: number, size: number) {
  // Clean vector AHCS shield-plus emblem matching Board 08
  page.drawRectangle({
    x,
    y,
    width: size,
    height: size,
    color: NAVY,
    borderColor: TEAL,
    borderWidth: 0.6,
  });
  // White medical cross inside shield
  const t = size * 0.22;
  const len = size * 0.6;
  page.drawRectangle({
    x: x + (size - t) / 2,
    y: y + (size - len) / 2,
    width: t,
    height: len,
    color: WHITE,
  });
  page.drawRectangle({
    x: x + (size - len) / 2,
    y: y + (size - t) / 2,
    width: len,
    height: t,
    color: WHITE,
  });
  // Small teal digital pixel squares top-right
  const px = size * 0.16;
  page.drawRectangle({
    x: x + size - px * 1.1,
    y: y + size - px * 1.1,
    width: px,
    height: px,
    color: TEAL,
  });
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return 'N/A';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toISOString().slice(0, 10);
}

export async function GET(request: NextRequest) {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Authentication required to download your Health Card PDF.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const requestedCardId = searchParams.get('cardId');

    let memberName = 'Verified Member';
    let clientIdStr = '';
    let cardId = '';
    let cardNumber = '';
    let cardVersion = 1;
    let issuedAt: string | null = null;
    let expiresAt: string | null = null;
    let rawQrToken = '';

    if (isPersistentDbMode()) {
      const ownerCard = await pgGetCardForOwnerPdf({
        userId: auth.user.id,
        requestedCardId,
      });
      memberName = ownerCard.memberName.slice(0, 32);
      clientIdStr = ownerCard.clientId;
      cardId = ownerCard.cardId;
      cardNumber = ownerCard.cardNumber;
      cardVersion = ownerCard.version;
      issuedAt = ownerCard.issuedAt;
      expiresAt = ownerCard.expiresAt;
      rawQrToken = ownerCard.rawQrToken;
    } else {
      const account = db.findAccountByUserId(auth.user.id);
      if (!account) {
        return NextResponse.json(
          { success: false, error: 'No member account found for this session.' },
          { status: 404 }
        );
      }

      const clientId = db.findClientIdByAccountId(account.id);
      const card = db.findCardByAccountId(account.id);
      const profile = db.findProfileByAccountId(account.id);

      if (requestedCardId && (!card || card.id !== requestedCardId)) {
        return NextResponse.json(
          { success: false, error: 'FORBIDDEN: You can only download your own issued AHCS Health Card.' },
          { status: 403 }
        );
      }

      if (!clientId || !card) {
        return NextResponse.json(
          { success: false, error: 'No issued AHCS Health Card found. Cards are issued only after officer approval.' },
          { status: 403 }
        );
      }

      if (card.status !== 'ACTIVE') {
        return NextResponse.json(
          {
            success: false,
            error: `Card PDF download is available only for ACTIVE cards (current status: ${card.status}).`,
          },
          { status: 403 }
        );
      }

      const qrToken = db.findActiveQrTokenByCardId(card.id);
      if (!qrToken || qrToken.isRevoked) {
        return NextResponse.json(
          { success: false, error: 'No active verification QR token found for this card.' },
          { status: 409 }
        );
      }

      memberName = (profile?.fullName || 'Verified Member').slice(0, 32);
      clientIdStr = clientId.clientId;
      cardId = card.id;
      cardNumber = card.cardNumber;
      cardVersion = card.version;
      issuedAt = card.activatedAt || card.createdAt;
      expiresAt = card.expiresAt;
      rawQrToken = qrToken.tokenRaw;
    }

    // Opaque revocable HTTPS verification URL ONLY — ZERO medical records or PII in QR
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin || 'https://ahcs.in').replace(/\/$/, '');
    const verificationUrl = `${baseUrl}/verify?token=${encodeURIComponent(rawQrToken)}`;

    const qrPngBuffer = await QRCode.toBuffer(verificationUrl, {
      type: 'png',
      width: 300,
      margin: 1,
      color: { dark: '#0B2342', light: '#FFFFFF' },
    });

    const pdf = await PDFDocument.create();
    pdf.setTitle(`AHCS Health Card — ${clientIdStr}`);
    pdf.setAuthor('AHCS — Advanced Health Care System');
    pdf.setSubject('Private Health ID Card (CR80)');

    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);
    const fontMono = await pdf.embedFont(StandardFonts.CourierBold);
    const qrImage = await pdf.embedPng(qrPngBuffer);

    const issuedLabel = formatDateShort(issuedAt);
    const expiresLabel = formatDateShort(expiresAt);

    // =========================================================================
    // PAGE 1 — FRONT (Board 08 CR80 Landscape)
    // =========================================================================
    const front = pdf.addPage([CARD_W, CARD_H]);
    front.drawRectangle({ x: 0, y: 0, width: CARD_W, height: CARD_H, color: WHITE });

    // Top-right soft mint header accent
    front.drawRectangle({ x: CARD_W * 0.62, y: CARD_H - 26, width: CARD_W * 0.38, height: 26, color: MINT });

    // Bottom teal & navy ribbon bands
    front.drawRectangle({ x: 0, y: 0, width: CARD_W, height: 22, color: TEAL });
    front.drawRectangle({ x: 0, y: 0, width: CARD_W, height: 15, color: NAVY });

    // Header Logo + Wordmark
    drawShieldMark(front, 12, CARD_H - 30, 17);
    front.drawText('AHCS', { x: 34, y: CARD_H - 22, size: 12.5, font: fontBold, color: NAVY });
    front.drawText('Advanced Health Care System', {
      x: 34,
      y: CARD_H - 29.5,
      size: 5.2,
      font: fontRegular,
      color: DARK_SLATE,
    });

    // Right status pill
    front.drawText('Private Health ID', {
      x: CARD_W - 62,
      y: CARD_H - 17,
      size: 6.2,
      font: fontBold,
      color: NAVY,
    });
    front.drawRectangle({
      x: CARD_W - 44,
      y: CARD_H - 27,
      width: 32,
      height: 8.5,
      color: MINT,
      borderColor: MINT_BORDER,
      borderWidth: 0.6,
    });
    front.drawText('ACTIVE', {
      x: CARD_W - 38.5,
      y: CARD_H - 24.5,
      size: 5.2,
      font: fontBold,
      color: TEAL,
    });

    // Avatar circle placeholder with centered initials (no fabricated stock photo)
    const cx = 32;
    const cy = 77;
    front.drawCircle({ x: cx, y: cy, size: 20, color: MINT, borderColor: TEAL, borderWidth: 1.2 });
    const initials = getInitials(memberName);
    const initialsSize = 11.5;
    const initialsWidth = fontBold.widthOfTextAtSize(initials, initialsSize);
    front.drawText(initials, { x: cx - initialsWidth / 2, y: cy - 4, size: initialsSize, font: fontBold, color: NAVY });

    // Identity fields (strictly bounded before QR border at CARD_W - 56)
    const maxIdentityW = CARD_W - 56 - 60 - 6;
    front.drawText('AHCS CLIENT ID', { x: 60, y: 95, size: 4.8, font: fontBold, color: SLATE });
    const idFit = fitText(clientIdStr, fontMono, maxIdentityW, 8.0, 6.2);
    front.drawText(idFit.text, { x: 60, y: 84, size: idFit.size, font: fontMono, color: NAVY });

    front.drawText('MEMBER NAME', { x: 60, y: 71, size: 4.8, font: fontBold, color: SLATE });
    const nameFit = fitText(memberName, fontBold, maxIdentityW, 8.0, 5.4);
    front.drawText(nameFit.text, { x: 60, y: 60, size: nameFit.size, font: fontBold, color: NAVY });

    front.drawText(`Issued: ${issuedLabel}  |  Valid Thru: ${expiresLabel}`, {
      x: 60,
      y: 48,
      size: 4.7,
      font: fontRegular,
      color: SLATE,
    });
    front.drawText(`Card No: ${cardNumber}  |  v${cardVersion}`, {
      x: 60,
      y: 40,
      size: 4.5,
      font: fontRegular,
      color: SLATE,
    });

    // Real Scannable Opaque QR Code (Front Right)
    front.drawRectangle({
      x: CARD_W - 56,
      y: 50,
      width: 44,
      height: 44,
      color: WHITE,
      borderColor: MINT_BORDER,
      borderWidth: 0.7,
    });
    front.drawImage(qrImage, { x: CARD_W - 54.5, y: 51.5, width: 41, height: 41 });
    front.drawText('SCAN TO VERIFY', {
      x: CARD_W - 53.5,
      y: 43,
      size: 4.2,
      font: fontBold,
      color: SLATE,
    });

    // Bottom ribbon text
    front.drawText('Private Health ID  |  Not a government or insurance card', {
      x: 12,
      y: 5.5,
      size: 4.8,
      font: fontRegular,
      color: WHITE,
    });
    front.drawText('ahcs.in', {
      x: CARD_W - 32,
      y: 5.5,
      size: 5.2,
      font: fontBold,
      color: WHITE,
    });

    // =========================================================================
    // PAGE 2 — BACK (Board 08 CR80 Landscape)
    // =========================================================================
    const back = pdf.addPage([CARD_W, CARD_H]);
    back.drawRectangle({ x: 0, y: 0, width: CARD_W, height: CARD_H, color: WHITE });

    // Top Navy Bar
    back.drawRectangle({ x: 0, y: CARD_H - 22, width: CARD_W, height: 22, color: NAVY });
    drawShieldMark(back, 10, CARD_H - 17.5, 13);
    back.drawText('AHCS  |  Private Health ID', {
      x: 28,
      y: CARD_H - 13.5,
      size: 7.4,
      font: fontBold,
      color: WHITE,
    });
    back.drawText('QR VERIFY', {
      x: CARD_W - 44,
      y: CARD_H - 13,
      size: 5.2,
      font: fontBold,
      color: TEAL,
    });

    // Left instructions column (strictly safe clearance from QR)
    back.drawText('How to use this card', { x: 12, y: CARD_H - 38, size: 7.2, font: fontBold, color: NAVY });

    const bullets = [
      'Present at participating AHCS healthcare facilities.',
      'QR holds only an opaque revocable reference.',
      'Zero medical records are stored inside this QR.',
      'In a medical emergency, call 108 or 112 first.',
    ];
    bullets.forEach((line, idx) => {
      const y = CARD_H - 52 - idx * 12;
      back.drawCircle({ x: 14, y: y + 2, size: 1.5, color: TEAL });
      back.drawText(line, { x: 19, y, size: 5.3, font: fontRegular, color: DARK_SLATE });
    });

    // Three Pillars Row
    back.drawLine({
      start: { x: 12, y: 39 },
      end: { x: CARD_W - 72, y: 39 },
      thickness: 0.5,
      color: MINT_BORDER,
    });
    back.drawText('Health identity', { x: 12, y: 29, size: 5.0, font: fontBold, color: NAVY });
    back.drawText('Care coordination', { x: 64, y: 29, size: 5.0, font: fontBold, color: NAVY });
    back.drawText('Your choice', { x: 126, y: 29, size: 5.0, font: fontBold, color: NAVY });

    // Right QR Code (Back)
    back.drawRectangle({
      x: CARD_W - 62,
      y: 52,
      width: 50,
      height: 50,
      color: WHITE,
      borderColor: MINT_BORDER,
      borderWidth: 0.8,
    });
    back.drawImage(qrImage, { x: CARD_W - 60, y: 54, width: 46, height: 46 });
    back.drawText('Status-Only Check', {
      x: CARD_W - 58.5,
      y: 43,
      size: 4.5,
      font: fontBold,
      color: SLATE,
    });

    // Bottom Disclaimer Band
    back.drawRectangle({ x: 0, y: 0, width: CARD_W, height: 18, color: MINT });
    back.drawLine({
      start: { x: 0, y: 18 },
      end: { x: CARD_W, y: 18 },
      thickness: 0.6,
      color: MINT_BORDER,
    });
    back.drawText('Not a government or insurance card. Verify status at ahcs.in/verify', {
      x: 18,
      y: 7,
      size: 5.2,
      font: fontBold,
      color: NAVY,
    });

    const pdfBytes = await pdf.save();

    if (isPersistentDbMode()) {
      await pgLogAudit({
        actorId: auth.user.id,
        action: 'CARD_PDF_DOWNLOADED',
        entityType: 'Card',
        entityId: cardId,
        ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
        userAgent: request.headers.get('user-agent') || null,
        metadata: { clientId: clientIdStr, cardNumber },
      });
    } else {
      db.logAudit({
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'CARD_PDF_DOWNLOADED',
        targetResource: 'CARD',
        targetId: cardId,
        ipAddress: request.headers.get('x-forwarded-for'),
        userAgent: request.headers.get('user-agent'),
        metadata: { clientId: clientIdStr, cardNumber },
      });
    }

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="AHCS-Health-Card-${clientIdStr}.pdf"`,
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[CARD_PDF_ERROR]', err?.message || 'PDF generation failed');
    return NextResponse.json(
      { success: false, error: 'Unable to generate personalized card PDF right now.' },
      { status: 500 }
    );
  }
}
