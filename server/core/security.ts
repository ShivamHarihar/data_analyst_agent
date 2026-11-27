import crypto from 'crypto';
import path from 'path';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const ENCRYPTION_KEY_BUFFER = crypto
  .createHash('sha256')
  .update(
    process.env.ENCRYPTION_KEY && process.env.ENCRYPTION_KEY.length >= 8
      ? process.env.ENCRYPTION_KEY
      : SESSION_SECRET
  )
  .digest();

export interface SessionPayload {
  userId: string;
  email: string;
  organizationId: string;
  workspaceId: string;
  isGuest?: boolean;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function encryptSensitiveConfig(plainObject: Record<string, unknown>): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY_BUFFER, iv);
  const json = JSON.stringify(plainObject);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitiveConfig(encryptedStr: string): Record<string, unknown> | null {
  try {
    const [ivHex, tagHex, dataHex] = encryptedStr.split(':');
    if (!ivHex || !tagHex || !dataHex) return null;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      ENCRYPTION_KEY_BUFFER,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function resolveSafePath(baseDir: string, unsafeFilename: string): string {
  const safeBase = path.basename(unsafeFilename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, safeBase);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid file path outside allowed storage boundary.');
  }
  return resolvedTarget;
}

export interface SQLValidationResult {
  valid: boolean;
  error?: string;
  normalizedSql?: string;
}

const FORBIDDEN_SQL_PATTERNS = [
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|REPLACE|MERGE|GRANT|REVOKE|EXECUTE|EXEC|CALL|COPY|ATTACH|DETACH|PRAGMA)\b/i,
  /--/,
  /\/\*/,
  /;/,
  /\bINTO\s+OUTFILE\b/i,
  /\bPG_SLEEP\b/i,
];

export function validateReadOnlySQL(rawSql: string, allowedTables: string[]): SQLValidationResult {
  const trimmed = rawSql.trim().replace(/;+$/, '').trim();
  if (!trimmed) {
    return { valid: false, error: 'SQL query cannot be empty.' };
  }
  if (!/^SELECT\b/i.test(trimmed)) {
    return { valid: false, error: 'Only read-only SELECT statements are permitted.' };
  }
  for (const pattern of FORBIDDEN_SQL_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        valid: false,
        error: 'Blocked unsafe SQL construct. Only single-statement read-only SELECT queries are allowed.',
      };
    }
  }
  const fromMatch = trimmed.match(/\bFROM\s+([a-zA-Z0-9_"-]+)/i);
  if (!fromMatch) {
    return { valid: false, error: 'Query must include a FROM <table> clause.' };
  }
  const tableName = fromMatch[1].replace(/"/g, '').toLowerCase();
  const normalizedAllowed = allowedTables.map((t) => t.toLowerCase());
  if (normalizedAllowed.length > 0 && !normalizedAllowed.includes(tableName)) {
    return {
      valid: false,
      error: `Table "${tableName}" is not in the workspace read-only allowlist (${allowedTables.join(', ')}).`,
    };
  }
  return { valid: true, normalizedSql: trimmed };
}
