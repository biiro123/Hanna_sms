import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db.ts';
import {
  canAccessRecycleBin,
  hasPermission,
  normalizePermissions,
  type AuthUser,
  type PermissionKey,
  type UserRole,
} from '../src/shared/types.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function verifyEnvAdminPasscode(inputPassword: string): boolean {
  const configured = process.env.ADMIN_PASSCODE;
  if (!configured || configured.trim().length === 0) {
    return false;
  }
  const a = crypto.createHash('sha256').update(inputPassword).digest();
  const b = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(a, b);
}

interface TokenPayload {
  user: AuthUser;
  exp: number;
}

export function signAuthToken(user: AuthUser): string {
  const payload: TokenPayload = {
    user,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyAuthToken(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.user || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '127.0.0.1';
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const tokenUser = verifyAuthToken(token);
  if (!tokenUser) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  if (tokenUser.id > 0) {
    const db = getDb();
    const row = db
      .prepare('SELECT id, username, full_name, role, assigned_class, permissions, status FROM users WHERE id = ?')
      .get(tokenUser.id) as
      | {
          id: number;
          username: string;
          full_name: string;
          role: UserRole;
          assigned_class: string | null;
          permissions: string | null;
          status: 'Active' | 'Inactive';
        }
      | undefined;

    if (!row || row.status !== 'Active') {
      res.status(403).json({ error: 'This account is inactive or no longer exists.' });
      return;
    }

    req.authUser = {
      id: row.id,
      username: row.username,
      full_name: row.full_name,
      role: row.role,
      assigned_class: row.assigned_class,
      status: row.status,
      permissions: normalizePermissions(row.permissions, row.role),
    };
  } else {
    req.authUser = {
      ...tokenUser,
      permissions: normalizePermissions(tokenUser.permissions, tokenUser.role),
    };
  }

  next();
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access restricted. ${req.authUser.role.toUpperCase()} role is not permitted to perform this action.`,
      });
      return;
    }
    next();
  };
}

export function isRecycleBinAuthorized(user?: AuthUser | null): boolean {
  return canAccessRecycleBin(user);
}

export function requireAdminOrDirector(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!isRecycleBinAuthorized(req.authUser)) {
    res.status(403).json({
      error: 'Restricted: Only Administrators or Directors can access or restore Recycle Bin items.',
    });
    return;
  }
  next();
}

export function requirePermission(required: PermissionKey | PermissionKey[]) {
  const keys = Array.isArray(required) ? required : [required];
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const allowed = keys.some((k) => hasPermission(req.authUser, k));
    if (!allowed) {
      res.status(403).json({
        error: 'Access denied. Administrator has not assigned this module permission to your account.',
      });
      return;
    }
    next();
  };
}

