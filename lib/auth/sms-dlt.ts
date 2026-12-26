import { getDltSmsProviderStatus, isLiveSmsOtpEnabled } from '@/lib/config/capabilities';

export interface SmsDispatchResult {
  success: boolean;
  provider: 'FAST2SMS_DLT' | 'TWILIO' | 'NONE';
  messageId?: string;
  error?: string;
  code?: string;
  httpStatus?: number;
}

export interface DltSmsEnv {
  FAST2SMS_API_KEY?: string;
  FAST2SMS_SENDER_ID?: string;
  FAST2SMS_DLT_TEMPLATE_ID?: string;
  FAST2SMS_ENTITY_ID?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM_NUMBER?: string;
  AHCS_LIVE_SMS_OTP_ENABLED?: string;
}

const DEFAULT_TIMEOUT_MS = 8000;

function extractIndian10Digit(mobile: string): string | null {
  const digits = mobile.replace(/[^0-9]/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return null;
}

/**
 * India DLT-compliant transactional SMS OTP adapter.
 *
 * Security & privacy rules:
 * - Gated behind `AHCS_LIVE_SMS_OTP_ENABLED === 'true'` (DEFAULT OFF).
 * - Fast2SMS uses explicit DLT route (`route: 'dlt'`, `sender_id`, `message` template ID, `entity_id`).
 *   Unapproved non-DLT quick-SMS routes are NOT used.
 * - Strict HTTP status (`res.ok`), timeout (`AbortSignal.timeout`), and JSON response checks.
 * - NEVER logs OTP codes, phone numbers, API keys, or raw provider payloads.
 * - Injectable `fetchImpl` supports zero-spend fake HTTP transport tests in CI.
 */
export async function sendDltTransactionalOtp(params: {
  mobile: string;
  code: string;
  fetchImpl?: typeof fetch;
  envOverride?: DltSmsEnv;
  bypassGateForUnitTest?: boolean;
  timeoutMs?: number;
}): Promise<SmsDispatchResult> {
  const env = params.envOverride || process.env;
  const fetchFn = params.fetchImpl || fetch;
  const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (!/^\d{6}$/.test(params.code)) {
    return { success: false, provider: 'NONE', error: 'OTP must be a 6-digit numeric code.', code: 'INVALID_OTP_FORMAT' };
  }

  const indian10 = extractIndian10Digit(params.mobile);
  if (!indian10) {
    return { success: false, provider: 'NONE', error: 'Valid 10-digit Indian mobile number (+91) is required.', code: 'INVALID_MOBILE' };
  }

  if (!params.bypassGateForUnitTest) {
    const flagEnabled = env.AHCS_LIVE_SMS_OTP_ENABLED === 'true' || isLiveSmsOtpEnabled();
    if (!flagEnabled) {
      return {
        success: false,
        provider: getDltSmsProviderStatus().provider,
        error: 'Live SMS OTP dispatch is disabled by feature flag (AHCS_LIVE_SMS_OTP_ENABLED=false).',
        code: 'SMS_FEATURE_FLAG_OFF',
      };
    }
  }

  const fast2Key = (env.FAST2SMS_API_KEY || '').trim();
  const senderId = (env.FAST2SMS_SENDER_ID || '').trim();
  const templateId = (env.FAST2SMS_DLT_TEMPLATE_ID || '').trim();
  const entityId = (env.FAST2SMS_ENTITY_ID || '').trim();

  // 1. India DLT-compliant Fast2SMS transactional route
  if (fast2Key) {
    if (!senderId || !templateId || !entityId) {
      return {
        success: false,
        provider: 'FAST2SMS_DLT',
        error: 'Fast2SMS DLT configuration incomplete (sender_id, template_id, and entity_id are required).',
        code: 'DLT_CONFIG_INCOMPLETE',
      };
    }

    try {
      const res = await fetchFn('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: fast2Key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'dlt',
          sender_id: senderId,
          message: templateId,
          variables_values: `${params.code}|`,
          entity_id: entityId,
          flash: 0,
          numbers: indian10,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        return {
          success: false,
          provider: 'FAST2SMS_DLT',
          httpStatus: res.status,
          error: 'Invalid JSON response from SMS provider.',
          code: 'SMS_PROVIDER_INVALID_RESPONSE',
        };
      }

      const accepted =
        res.ok &&
        data?.return === true &&
        typeof data?.request_id === 'string' &&
        data.request_id.trim().length > 0;

      if (!accepted) {
        return {
          success: false,
          provider: 'FAST2SMS_DLT',
          httpStatus: res.status,
          error: 'SMS provider rejected the DLT OTP request.',
          code: 'SMS_PROVIDER_REJECTED',
        };
      }

      return {
        success: true,
        provider: 'FAST2SMS_DLT',
        httpStatus: res.status,
        messageId: data.request_id.trim(),
      };
    } catch (err: any) {
      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      return {
        success: false,
        provider: 'FAST2SMS_DLT',
        error: isTimeout ? 'SMS provider timed out.' : 'SMS provider unreachable.',
        code: isTimeout ? 'SMS_PROVIDER_TIMEOUT' : 'SMS_PROVIDER_UNREACHABLE',
      };
    }
  }

  // 2. Twilio fallback (requires explicit credentials)
  const twilioSid = (env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = (env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = (env.TWILIO_FROM_NUMBER || '').trim();
  if (twilioSid && twilioToken && twilioFrom) {
    try {
      const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const form = new URLSearchParams();
      form.append('To', `+91${indian10}`);
      form.append('From', twilioFrom);
      form.append('Body', `Your AHCS verification code is ${params.code}. Valid for 5 minutes. Do not share this code.`);

      const res = await fetchFn(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(timeoutMs),
        }
      );

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        return {
          success: false,
          provider: 'TWILIO',
          httpStatus: res.status,
          error: 'Invalid JSON response from SMS provider.',
          code: 'SMS_PROVIDER_INVALID_RESPONSE',
        };
      }

      const accepted =
        res.ok &&
        typeof data?.sid === 'string' &&
        data.sid.startsWith('SM') &&
        !data?.error_code;

      if (!accepted) {
        return {
          success: false,
          provider: 'TWILIO',
          httpStatus: res.status,
          error: 'SMS provider rejected the OTP request.',
          code: 'SMS_PROVIDER_REJECTED',
        };
      }

      return {
        success: true,
        provider: 'TWILIO',
        httpStatus: res.status,
        messageId: data.sid,
      };
    } catch (err: any) {
      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      return {
        success: false,
        provider: 'TWILIO',
        error: isTimeout ? 'SMS provider timed out.' : 'SMS provider unreachable.',
        code: isTimeout ? 'SMS_PROVIDER_TIMEOUT' : 'SMS_PROVIDER_UNREACHABLE',
      };
    }
  }

  return {
    success: false,
    provider: 'NONE',
    error: 'No transactional SMS OTP provider is configured.',
    code: 'SMS_NOT_CONFIGURED',
  };
}
