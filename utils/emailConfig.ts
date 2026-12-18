// Pure email configuration and response-status helpers (Node 22 type-strippable).
// Used by both server.ts and client email services.

export type EmailDeliveryStatus = 'sent' | 'failed' | 'not_configured' | 'skipped_duplicate';

export type DomainVerificationStatus =
  | 'verified'
  | 'pending'
  | 'not_started'
  | 'temporary_failure'
  | 'failed'
  | 'not_added'
  | 'sandbox'
  | 'blocked'
  | 'unknown';

export const BLOCKED_SENDER_DOMAINS = new Set<string>([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.uk',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'mail.com',
  'gmx.com'
]);

const HEADER_UNSAFE_REGEX = /[\r\n\0]/;
const STRICT_EMAIL_REGEX = /^[^\s@<>",;:\\]+@[^\s@<>",;:\\]+\.[^\s@<>",;:\\]{2,}$/;

export interface ParsedFromHeader {
  valid: boolean;
  formatted: string;
  address: string | null;
  domain: string | null;
  displayName: string | null;
  reason: string | null;
}

export const parseFromHeader = (raw: string): ParsedFromHeader => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      formatted: '',
      address: null,
      domain: null,
      displayName: null,
      reason: 'EMAIL_FROM is empty.'
    };
  }
  if (trimmed.length > 254 || HEADER_UNSAFE_REGEX.test(trimmed)) {
    return {
      valid: false,
      formatted: '',
      address: null,
      domain: null,
      displayName: null,
      reason: 'EMAIL_FROM contains invalid characters or exceeds maximum length.'
    };
  }

  let displayName: string | null = null;
  let candidateAddress = trimmed;

  if (trimmed.includes('<') || trimmed.includes('>')) {
    const match = trimmed.match(/^([^<>]*?)<([^<>]+)>$/);
    if (!match) {
      return {
        valid: false,
        formatted: '',
        address: null,
        domain: null,
        displayName: null,
        reason: 'Invalid EMAIL_FROM format. Use "W-LORD MARKET <orders@yourdomain.com>" or "orders@yourdomain.com".'
      };
    }
    const rawName = match[1].trim().replace(/^"(.*)"$/, '$1').trim();
    if (rawName.includes('"') || rawName.length > 100) {
      return {
        valid: false,
        formatted: '',
        address: null,
        domain: null,
        displayName: null,
        reason: 'Display name in EMAIL_FROM is invalid.'
      };
    }
    displayName = rawName || null;
    candidateAddress = match[2].trim();
  }

  const address = candidateAddress.toLowerCase();
  if (!STRICT_EMAIL_REGEX.test(address)) {
    return {
      valid: false,
      formatted: '',
      address: null,
      domain: null,
      displayName: null,
      reason: 'EMAIL_FROM must contain a valid email address such as orders@yourdomain.com.'
    };
  }

  const atIndex = address.lastIndexOf('@');
  const domain = address.slice(atIndex + 1).toLowerCase();
  const formatted = displayName ? `${displayName} <${address}>` : address;

  return {
    valid: true,
    formatted,
    address,
    domain,
    displayName,
    reason: null
  };
};

export interface EvaluatedEmailConfig {
  apiKey: string;
  apiKeyConfigured: boolean;
  apiKeyValid: boolean;
  apiKeyWarning: string | null;
  from: string;
  fromAddress: string | null;
  fromConfigured: boolean;
  fromValid: boolean;
  fromBlockedDomain: boolean;
  fromDomain: string | null;
  isSandboxSender: boolean;
  replyTo: string;
  replyToInvalid: boolean;
  adminEmail: string;
  adminEmailInvalid: boolean;
  configured: boolean;
  configStatus: 'ok' | 'not_configured' | 'failed';
  configHttpStatus: number;
  configError: string | null;
}

export const evaluateEmailConfig = (
  env: { apiKey?: string; from?: string; replyTo?: string; adminEmail?: string },
  defaultReplyTo: string,
  defaultAdminEmail: string = defaultReplyTo
): EvaluatedEmailConfig => {
  const apiKey = String(env.apiKey || '').trim();
  const apiKeyConfigured = apiKey.length > 0;
  const apiKeyValid = apiKeyConfigured && !HEADER_UNSAFE_REGEX.test(apiKey) && !/\s/.test(apiKey);
  const apiKeyWarning =
    apiKeyValid && !apiKey.startsWith('re_')
      ? 'RESEND_API_KEY does not start with "re_". Confirm you copied a valid Resend API key.'
      : null;

  const rawFrom = String(env.from || '').trim();
  const fromConfigured = rawFrom.length > 0;
  const parsedFrom = parseFromHeader(rawFrom);
  const fromDomain = parsedFrom.valid ? parsedFrom.domain : null;
  const fromBlockedDomain = Boolean(fromDomain && BLOCKED_SENDER_DOMAINS.has(fromDomain));
  const isSandboxSender = Boolean(
    parsedFrom.valid && (fromDomain === 'resend.dev' || parsedFrom.address === 'onboarding@resend.dev')
  );
  const fromValid = parsedFrom.valid && !fromBlockedDomain;

  const rawReplyTo = String(env.replyTo || '').trim();
  const replyToValid = Boolean(
    rawReplyTo && !HEADER_UNSAFE_REGEX.test(rawReplyTo) && STRICT_EMAIL_REGEX.test(rawReplyTo.toLowerCase())
  );
  const replyToInvalid = Boolean(rawReplyTo && !replyToValid);
  const replyTo = replyToValid ? rawReplyTo.toLowerCase() : defaultReplyTo;

  const rawAdminEmail = String(env.adminEmail || '').trim();
  const adminEmailValid = Boolean(
    rawAdminEmail && !HEADER_UNSAFE_REGEX.test(rawAdminEmail) && STRICT_EMAIL_REGEX.test(rawAdminEmail.toLowerCase())
  );
  const adminEmailInvalid = Boolean(rawAdminEmail && !adminEmailValid);
  const adminEmail = adminEmailValid ? rawAdminEmail.toLowerCase() : defaultAdminEmail;

  const configured = apiKeyValid && fromValid;
  let configStatus: 'ok' | 'not_configured' | 'failed' = 'ok';
  let configHttpStatus = 200;
  let configError: string | null = null;

  if (fromConfigured && fromBlockedDomain && fromDomain) {
    configStatus = 'failed';
    configHttpStatus = 422;
    configError = `Invalid EMAIL_FROM sender domain ("${fromDomain}"). Free email domains such as Gmail cannot be verified or used as the sender address in Resend. Verify a custom domain you own in Resend and set EMAIL_FROM to an address on that domain (for example, W-LORD MARKET <orders@yourdomain.com>). Customer replies are already routed to ${replyTo} via Reply-To, and customer recipient addresses stay unchanged.`;
    if (!apiKeyConfigured) {
      configError += ' Also set RESEND_API_KEY in your server environment variables.';
    } else if (!apiKeyValid) {
      configError += ' Also fix RESEND_API_KEY, which contains invalid whitespace or newline characters.';
    }
  } else if (fromConfigured && !parsedFrom.valid) {
    configStatus = 'failed';
    configHttpStatus = 422;
    configError = parsedFrom.reason || 'Invalid EMAIL_FROM format.';
  } else if (apiKeyConfigured && !apiKeyValid) {
    configStatus = 'failed';
    configHttpStatus = 422;
    configError = 'RESEND_API_KEY contains invalid whitespace or newline characters.';
  } else if (!apiKeyConfigured || !fromConfigured) {
    configStatus = 'not_configured';
    configHttpStatus = 503;
    const missing: string[] = [];
    if (!apiKeyConfigured) missing.push('RESEND_API_KEY');
    if (!fromConfigured) missing.push('EMAIL_FROM');
    configError = `Email provider is not configured. Missing server environment variable(s): ${missing.join(', ')}. Set EMAIL_FROM to an address on a custom domain you verified in Resend (not Gmail).`;
  }

  return {
    apiKey,
    apiKeyConfigured,
    apiKeyValid,
    apiKeyWarning,
    from: parsedFrom.valid ? parsedFrom.formatted : '',
    fromAddress: parsedFrom.address,
    fromConfigured,
    fromValid,
    fromBlockedDomain,
    fromDomain,
    isSandboxSender,
    replyTo,
    replyToInvalid,
    adminEmail,
    adminEmailInvalid,
    configured,
    configStatus,
    configHttpStatus,
    configError
  };
};

export const formatResendError = (
  httpStatus: number,
  body: { message?: string; name?: string } | null,
  fromDomain: string | null,
  replyTo: string
): string => {
  const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';

  if (/domain is not verified|not verified/i.test(rawMessage)) {
    return `${rawMessage} Verify "${fromDomain || 'your sender domain'}" in the Resend dashboard (Domains -> DNS records -> Verify), and do not use a Gmail or other free consumer email address as EMAIL_FROM. Customer replies go to ${replyTo} via Reply-To.`;
  }
  if (httpStatus === 401 || /api key is invalid/i.test(rawMessage)) {
    return `${rawMessage || 'Invalid Resend API key.'} Check RESEND_API_KEY in your server environment variables.`;
  }
  if (httpStatus === 403 && /only send testing emails/i.test(rawMessage)) {
    return `${rawMessage} Resend's sandbox sender can only deliver to your Resend account email. Verify a custom domain you own in Resend and set EMAIL_FROM to an address on that domain.`;
  }
  if (rawMessage) return rawMessage;
  return `Email provider returned HTTP ${httpStatus}.`;
};

/**
 * Strictly determines an email log status from an API HTTP response.
 * Never marks an email as 'sent' unless the HTTP status is OK, the API reports
 * sent=true and status='sent', AND Resend returned a non-empty providerMessageId.
 */
export const resolveEmailLogStatus = (resOk: boolean, data: unknown): EmailDeliveryStatus => {
  const payload = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const msgId = typeof payload.providerMessageId === 'string' ? payload.providerMessageId.trim() : '';

  if (resOk && payload.sent === true && payload.status === 'sent' && msgId.length > 0) {
    return 'sent';
  }
  if (payload.status === 'not_configured') {
    return 'not_configured';
  }
  if (resOk && payload.status === 'skipped_duplicate') {
    return 'skipped_duplicate';
  }
  return 'failed';
};
