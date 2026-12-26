import { ProviderRecord } from '@/lib/db/types';

// Strict safe format: letters, digits, hyphens, underscores, 6..128 chars
const SAFE_REF_REGEX = /^[A-Za-z0-9_-]{6,128}$/;

export function normalizeVerificationInput(raw: string): {
  valid: boolean;
  value: string;
  reason?: string;
} {
  const value = raw.trim();
  if (!value) {
    return {
      valid: false,
      value: '',
      reason: 'Please provide an AHCS Client ID or Card Verification Reference.',
    };
  }
  if (value.length < 6 || value.length > 128 || !SAFE_REF_REGEX.test(value)) {
    return {
      valid: false,
      value: '',
      reason: 'Invalid identifier format. Enter a valid AHCS Client ID or opaque card reference.',
    };
  }
  return { valid: true, value };
}

/**
 * Deduplicate providers by normalized registrationNumber OR (name + city).
 * Prevents duplicate rows in the public healthcare directory (Audit P0-04).
 */
export function deduplicateProviders(list: ProviderRecord[]): ProviderRecord[] {
  const seenReg = new Set<string>();
  const seenNameCity = new Set<string>();
  const result: ProviderRecord[] = [];

  for (const p of list) {
    const regKey = (p.registrationNumber || '').trim().toUpperCase();
    const nameCityKey = `${(p.name || '').trim().toLowerCase()}|${(p.city || '').trim().toLowerCase()}`;
    if (regKey && seenReg.has(regKey)) continue;
    if (seenNameCity.has(nameCityKey)) continue;
    if (regKey) seenReg.add(regKey);
    seenNameCity.add(nameCityKey);
    result.push(p);
  }
  return result;
}
