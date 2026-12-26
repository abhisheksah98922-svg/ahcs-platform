import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { PDFDocument } from 'pdf-lib';
import {
  normalizeVerificationInput,
  deduplicateProviders,
} from '@/lib/verification/helpers';
import { ProviderRecord } from '@/lib/db/types';

describe('Audit P0-01: Verification Input Validation', () => {
  it('rejects empty or whitespace input', () => {
    expect(normalizeVerificationInput('')).toMatchObject({ valid: false });
    expect(normalizeVerificationInput('   ')).toMatchObject({ valid: false });
  });

  it('rejects too-short and malformed inputs cleanly', () => {
    expect(normalizeVerificationInput('abc')).toMatchObject({ valid: false });
    expect(normalizeVerificationInput("'; DROP TABLE users;--")).toMatchObject({ valid: false });
    expect(normalizeVerificationInput('AHCS 12345 !@#')).toMatchObject({ valid: false });
    expect(normalizeVerificationInput('<script>alert(1)</script>')).toMatchObject({ valid: false });
  });

  it('accepts valid Client IDs and opaque card tokens', () => {
    expect(normalizeVerificationInput('AHCS-DEL-2026-0001')).toEqual({
      valid: true,
      value: 'AHCS-DEL-2026-0001',
    });
    expect(normalizeVerificationInput('  tok_9f8a7b6c5d4e3f2a1b  ')).toEqual({
      valid: true,
      value: 'tok_9f8a7b6c5d4e3f2a1b',
    });
  });
});

describe('Audit P0-04: Directory Deduplication', () => {
  const mkProvider = (id: string, name: string, city: string, reg: string): ProviderRecord => ({
    id,
    name,
    category: 'CLINIC',
    registrationNumber: reg,
    medicalCouncil: 'KMC',
    address: 'Addr',
    city,
    state: 'Karnataka',
    pinCode: '560001',
    phone: '0000000000',
    email: 'test@example.invalid',
    services: ['Consultation'],
    partnerTier: 'STANDARD',
    operatingHours: '09:00-18:00',
    status: 'VERIFIED',
    verifiedAt: null,
    verifiedByOfficerId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  it('removes duplicate entries sharing name+city even with different registration numbers', () => {
    const input = [
      mkProvider('P1', 'Example Care Clinic', 'Bengaluru', 'REG-1'),
      mkProvider('P2', 'Example Care Clinic', 'Bengaluru', 'REG-2'),
      mkProvider('P3', 'Example Care Clinic', 'Mumbai', 'REG-3'),
    ];
    const out = deduplicateProviders(input);
    expect(out.map((p) => p.id)).toEqual(['P1', 'P3']);
  });

  it('removes duplicate entries sharing registration number', () => {
    const input = [
      mkProvider('P1', 'Clinic A', 'Bengaluru', 'REG-SAME'),
      mkProvider('P2', 'Clinic B', 'Bengaluru', 'reg-same'),
    ];
    const out = deduplicateProviders(input);
    expect(out.map((p) => p.id)).toEqual(['P1']);
  });
});

describe('Audit P0-02: CR80 DEMO Sample Card PDF Integrity', () => {
  it('exists with 2 pages at exact CR80 landscape dimensions (85.60 x 53.98 mm)', async () => {
    const pdfPath = path.join(process.cwd(), 'public', 'downloads', 'ahcs_smart_card_cr80.pdf');
    expect(fs.existsSync(pdfPath)).toBe(true);
    const bytes = fs.readFileSync(pdfPath);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);

    const ptToMm = 25.4 / 72;
    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      expect(Math.abs(width * ptToMm - 85.6)).toBeLessThan(0.5);
      expect(Math.abs(height * ptToMm - 53.98)).toBeLessThan(0.5);
    }
  });
});
