import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser, UserRole } from '../db/users.ts';

// Temporary development mode toggle: set ENABLE_FIREBASE_AUTH=true to restore mandatory Google Sign-In
export const IS_AUTH_ENABLED = process.env.ENABLE_FIREBASE_AUTH === 'true';

export interface AuthRequest extends Request {
  user?: Partial<DecodedIdToken> & { uid: string; email?: string; name?: string };
  userRole?: UserRole;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;

  if (!IS_AUTH_ENABLED && (!authHeader || !authHeader.startsWith('Bearer '))) {
    try {
      const devUid = 'dev-operator';
      const devEmail = 'dev-operator@egat.local';
      const devName = 'EGAT Development Engineer';
      const dbUser = await getOrCreateUser(devUid, devEmail, devName);
      req.user = { uid: devUid, email: devEmail, name: devName };
      req.userRole = (dbUser?.role as UserRole) || 'admin';
      return next();
    } catch (error) {
      console.error('Development auth fallback error:', error);
      req.user = { uid: 'dev-operator', email: 'dev-operator@egat.local', name: 'EGAT Development Engineer' };
      req.userRole = 'admin';
      return next();
    }
  }

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    if (decodedToken.email) {
      const dbUser = await getOrCreateUser(
        decodedToken.uid,
        decodedToken.email,
        typeof decodedToken.name === 'string' ? decodedToken.name : null
      );
      req.userRole = (dbUser?.role as UserRole) || 'viewer';
    } else {
      req.userRole = 'viewer';
    }
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireRole = (allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const role = req.userRole ?? 'viewer';
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({
        error: `Forbidden: Requires one of [${allowedRoles.join(', ')}] role (current: ${role}).`,
      });
    }
    next();
  };
};
