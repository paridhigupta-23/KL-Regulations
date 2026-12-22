import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthProviderMode, AuthUser, UserRole } from '../src/types/platform.ts';

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const revokedTokenIds = new Set<string>();

export interface TokenPayload {
  jti: string;
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  authProvider: AuthProviderMode;
  department?: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  tokenJti?: string;
}

export function getAuthProviderMode(): AuthProviderMode {
  const configured = (process.env.KLH_AUTH_PROVIDER ?? 'demo').trim().toLowerCase();
  if (configured === 'oidc' || configured === 'sso') {
    return 'oidc_unconfigured';
  }
  return 'demo';
}

export function isFacultyEnvPasscodeConfigured(): boolean {
  return Boolean(process.env.FACULTY_PASSCODE && process.env.FACULTY_PASSCODE.trim().length > 0);
}

/**
 * Verifies a plaintext passcode against process.env.FACULTY_PASSCODE using
 * constant-time SHA-256 digest comparison to prevent timing leaks.
 */
export function verifyFacultyEnvPasscode(input: string): boolean {
  const expected = process.env.FACULTY_PASSCODE?.trim();
  if (!expected || !input) return false;
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Hashes a user password with per-user random salt using Node crypto.scrypt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

/**
 * Verifies a password against a stored scrypt hash in constant time.
 */
export function verifyPassword(password: string, stored: string): boolean {
  if (!stored.startsWith('scrypt:')) return false;
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function base64UrlEncode(value: string | Buffer): string {
  return Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf-8');
}

function signData(data: string): string {
  return base64UrlEncode(crypto.createHmac('sha256', SESSION_SECRET).update(data).digest());
}

/**
 * Issues a server-signed HMAC-SHA256 bearer session token.
 * Role is strictly embedded server-side and cannot be tampered with by clients.
 */
export function issueSessionToken(user: AuthUser): { token: string; expiresAt: string } {
  const now = Date.now();
  const payload: TokenPayload = {
    jti: crypto.randomUUID(),
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    authProvider: user.authProvider,
    department: user.department,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const signature = signData(encoded);
  return {
    token: `${encoded}.${signature}`,
    expiresAt: new Date(payload.exp).toISOString(),
  };
}

export function verifySessionToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  const expectedSig = signData(encoded);
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as TokenPayload;
    if (
      !parsed?.sub ||
      !parsed?.jti ||
      (parsed.role !== 'student' && parsed.role !== 'faculty') ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    if (revokedTokenIds.has(parsed.jti)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function revokeToken(jti?: string): void {
  if (jti) {
    revokedTokenIds.add(jti);
    // Keep revocation list bounded
    if (revokedTokenIds.size > 5000) {
      const first = revokedTokenIds.values().next().value;
      if (first) revokedTokenIds.delete(first);
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function canAccessRole(userRole: UserRole, required: UserRole): boolean {
  if (required === 'student') {
    return userRole === 'student' || userRole === 'faculty';
  }
  return userRole === 'faculty';
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Your session has expired or is invalid. Please sign in again.' });
    return;
  }
  req.user = {
    id: payload.sub,
    email: payload.email,
    name: payload.name,
    role: payload.role,
    authProvider: payload.authProvider,
    department: payload.department,
    createdAt: new Date(payload.iat).toISOString(),
  };
  req.tokenJti = payload.jti;
  next();
}

export function requireRole(role: UserRole) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      if (!req.user || !canAccessRole(req.user.role, role)) {
        res.status(403).json({
          error:
            role === 'faculty'
              ? 'Faculty role required. Students cannot access faculty intelligence endpoints.'
              : 'Insufficient permissions for this resource.',
        });
        return;
      }
      next();
    });
  };
}
