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
  /** Numeric Message ID assigned by Fast2SMS DLT Manager (for official `route: 'dlt'`). */
  FAST2SMS_DLT_MESSAGE_ID?: string;
  /** 19-digit TRAI DLT Template ID (used with `route: 'dlt_manual'`). */
  FAST2SMS_DLT_TEMPLATE_ID?: string;
  /** TRAI DLT Principal Entity ID (used with `route: 'dlt_manual'`). */
  FAST2SMS_ENTITY_ID?: string;
  /** Exact approved DLT template text containing `{#var#}` (used with `route: 'dlt_manual'`). */
  FAST2SMS_DLT_MESSAGE_TEMPLATE?: string;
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
 * Verified against official Fast2SMS `bulkV2` documentation (https://docs.fast2sms.com):
 * - `route: 'dlt'` requires:
 *     `sender_id` (DLT header), `message` (Fast2SMS DLT Manager numeric Message ID),
 *     `variables_values` (single OTP value without trailing pipe for 1 `{#var#}`), `numbers`.
 * - `route: 'dlt_manual'` requires:
 *     `sender_id`, `message` (exact DLT-approved text with `{#var#}` replaced),
 *     `template_id` (TRAI 19-digit template ID), `entity_id` (Principal Entity ID), `numbers`.
 * - Response schema: `{ return: boolean, request_id: string, message?: string[] }`.
 *
 * Security & privacy rules:
 * - Gated behind `AHCS_LIVE_SMS_OTP_ENABLED === 'true'` (DEFAULT OFF).
 * - Zero non-DLT quick-SMS fallback.
 * - Strict HTTP status (`res.ok`), timeout (`AbortSignal.timeout`), and JSON schema validation.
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
  const messageId = (env.FAST2SMS_DLT_MESSAGE_ID || '').trim();
  const templateId = (env.FAST2SMS_DLT_TEMPLATE_ID || '').trim();
  const entityId = (env.FAST2SMS_ENTITY_ID || '').trim();
  const messageTemplate = (env.FAST2SMS_DLT_MESSAGE_TEMPLATE || '').trim();

  // 1. Official Fast2SMS DLT (`route: 'dlt'` or `route: 'dlt_manual'`)
  if (fast2Key) {
    let payload: Record<string, unknown> | null = null;

    if (senderId && messageId) {
      // Official `route: 'dlt'`: `message` is the Fast2SMS DLT Manager numeric Message ID
      payload = {
        route: 'dlt',
        sender_id: senderId,
        message: messageId,
        variables_values: params.code,
        numbers: indian10,
      };
    } else if (senderId && templateId && entityId && messageTemplate.includes('{#var#}')) {
      // Official `route: 'dlt_manual'`: exact approved template text + TRAI template_id + entity_id
      payload = {
        route: 'dlt_manual',
        sender_id: senderId,
        message: messageTemplate.replace('{#var#}', params.code),
        template_id: templateId,
        entity_id: entityId,
        numbers: indian10,
      };
    }

    if (!payload) {
      return {
        success: false,
        provider: 'FAST2SMS_DLT',
        error:
          'Fast2SMS DLT configuration incomplete. Provide sender_id + FAST2SMS_DLT_MESSAGE_ID (route=dlt), OR sender_id + FAST2SMS_DLT_TEMPLATE_ID + FAST2SMS_ENTITY_ID + FAST2SMS_DLT_MESSAGE_TEMPLATE containing {#var#} (route=dlt_manual).',
        code: 'DLT_CONFIG_INCOMPLETE',
      };
    }

    try {
      const res = await fetchFn('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          Authorization: fast2Key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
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

      const validMessageArray =
        data?.message === undefined ||
        typeof data.message === 'string' ||
        Array.isArray(data.message);

      const accepted =
        res.ok &&
        data?.return === true &&
        typeof data?.request_id === 'string' &&
        data.request_id.trim().length > 0 &&
        validMessageArray;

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
