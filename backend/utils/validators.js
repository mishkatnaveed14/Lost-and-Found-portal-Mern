export function assertSafeString(value, fieldName, { required = false, maxLength = 500 } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) {
      const err = new Error(`${fieldName} is required.`);
      err.statusCode = 400;
      throw err;
    }
    return '';
  }

  if (typeof value !== 'string') {
    const err = new Error(`${fieldName} must be a valid string.`);
    err.statusCode = 400;
    throw err;
  }

  const trimmed = value.trim();
  if (required && trimmed.length === 0) {
    const err = new Error(`${fieldName} cannot be empty.`);
    err.statusCode = 400;
    throw err;
  }

  if (trimmed.length > maxLength) {
    const err = new Error(`${fieldName} exceeds maximum length of ${maxLength} characters.`);
    err.statusCode = 400;
    throw err;
  }

  return trimmed;
}

export function assertValidEmail(email) {
  const cleaned = assertSafeString(email, 'Email', { required: true, maxLength: 140 }).toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleaned)) {
    const err = new Error('Please provide a valid email address.');
    err.statusCode = 400;
    throw err;
  }
  return cleaned;
}

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'trashmail.com',
  'throwawaymail.com',
  'sharklasers.com',
  'getnada.com',
  'dispostable.com',
]);

export function getAllowedEmailDomains() {
  const raw = process.env.ALLOWED_EMAIL_DOMAINS || '';
  return raw
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@+/, ''))
    .filter(Boolean);
}

export function assertAllowedCampusEmail(email) {
  const cleaned = assertValidEmail(email);
  const domain = cleaned.split('@')[1] || '';

  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    const err = new Error('Disposable or temporary email addresses are not permitted.');
    err.statusCode = 400;
    throw err;
  }

  const allowedDomains = getAllowedEmailDomains();
  if (allowedDomains.length > 0) {
    const isAllowed = allowedDomains.some((allowed) =>
      allowed.startsWith('.') ? domain.endsWith(allowed) : domain === allowed
    );
    if (!isAllowed) {
      const err = new Error(
        `Registration requires an approved campus email domain (${allowedDomains.map((d) => `@${d.replace(/^\./, '')}`).join(', ')}).`
      );
      err.statusCode = 403;
      throw err;
    }
  }

  return cleaned;
}

export function assertStrongPassword(password, fieldName = 'Password') {
  const cleaned = assertSafeString(password, fieldName, { required: true, maxLength: 128 });
  const hasMinLen = cleaned.length >= 8;
  const hasUpper = /[A-Z]/.test(cleaned);
  const hasLower = /[a-z]/.test(cleaned);
  const hasDigit = /[0-9]/.test(cleaned);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(cleaned);

  if (!hasMinLen || !hasUpper || !hasLower || !hasDigit || !hasSpecial) {
    const err = new Error(
      `${fieldName} must be at least 8 characters and include uppercase, lowercase, a number, and a special character.`
    );
    err.statusCode = 400;
    throw err;
  }
  return cleaned;
}

export function assertEnum(value, allowedValues, fieldName) {
  const cleaned = assertSafeString(value, fieldName, { required: true, maxLength: 80 });
  if (!allowedValues.includes(cleaned)) {
    const err = new Error(`Invalid ${fieldName}. Allowed: ${allowedValues.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }
  return cleaned;
}

export function sanitizeUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return '';
}
