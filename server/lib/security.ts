import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from '../db.ts';

interface AdminSession {
  token: string;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours
const activeSessions = new Map<string, AdminSession>();

export function hashPassword(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(passcode: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(passcode, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function getAdminAuthStatus(): {
  configuredViaEnv: boolean;
  claimedInDb: boolean;
  needsInitialClaim: boolean;
} {
  const envPass = (process.env.ADMIN_SYNC_PASSCODE || '').trim();
  if (envPass.length > 0) {
    return { configuredViaEnv: true, claimedInDb: false, needsInitialClaim: false };
  }
  const row = db.prepare("SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'").get() as { value: string } | undefined;
  return {
    configuredViaEnv: false,
    claimedInDb: Boolean(row?.value),
    needsInitialClaim: !row?.value,
  };
}

export function claimInitialAdminPasscode(passcode: string): { ok: boolean; error?: string; token?: string } {
  const status = getAdminAuthStatus();
  if (!status.needsInitialClaim) {
    return { ok: false, error: 'Admin passcode is already configured.' };
  }
  if (!passcode || passcode.trim().length < 6) {
    return { ok: false, error: 'Passcode must be at least 6 characters.' };
  }
  const hashed = hashPassword(passcode.trim());
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT OR IGNORE INTO app_settings (key, value, updated_at)
    VALUES ('admin_passcode_hash', ?, ?)
  `).run(hashed, now);

  if (result.changes === 0) {
    return { ok: false, error: 'Admin passcode was already claimed.' };
  }
  return { ok: true, token: issueSessionToken() };
}

export function verifyAdminLogin(passcode: string): { ok: boolean; error?: string; token?: string } {
  const trimmed = (passcode || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Passcode is required.' };
  }
  const envPass = (process.env.ADMIN_SYNC_PASSCODE || '').trim();
  if (envPass.length > 0) {
    const a = Buffer.from(trimmed);
    const b = Buffer.from(envPass);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { ok: true, token: issueSessionToken() };
    }
    return { ok: false, error: 'Invalid admin passcode.' };
  }
  const row = db.prepare("SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'").get() as { value: string } | undefined;
  if (!row?.value) {
    return { ok: false, error: 'Admin passcode has not been set up yet.' };
  }
  if (!verifyPassword(trimmed, row.value)) {
    return { ok: false, error: 'Invalid admin passcode.' };
  }
  return { ok: true, token: issueSessionToken() };
}

function issueSessionToken(): string {
  cleanupExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  activeSessions.set(token, { token, createdAt: now, expiresAt: now + SESSION_TTL_MS });
  return token;
}

export function revokeSessionToken(token: string | undefined): void {
  if (token) activeSessions.delete(token);
}

export function isValidAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const session = activeSessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}

function cleanupExpiredSessions(): void {
  const now = Date.now();
  for (const [k, v] of activeSessions.entries()) {
    if (now > v.expiresAt) activeSessions.delete(k);
  }
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice('Bearer '.length).trim();
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isValidAdminToken(token)) {
    res.status(401).json({
      error: 'Administrator authentication is required for data synchronization and dataset import operations.',
    });
    return;
  }
  next();
}
