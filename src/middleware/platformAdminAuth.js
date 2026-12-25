import jwt from 'jsonwebtoken';
import { db } from '../prisma/db.ts';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters');
  }

  return secret;
}

function getPlatformAdminEmails() {
  return (process.env.PLATFORM_ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export async function authenticatePlatformAdmin(req, res, next) {
  try {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
      return res.status(401).json({
        status: 'error',
        message: 'Platform admin authentication required',
      });
    }

    const token = authorization.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        status: 'error',
        message: 'Access token is missing',
      });
    }

    const decoded = jwt.verify(token, getJwtSecret());

    if (
      typeof decoded !== 'object' ||
      !Number.isInteger(decoded.userId) ||
      !Number.isInteger(decoded.tokenVersion) ||
      decoded.type !== 'platform_admin_access'
    ) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid platform admin token',
      });
    }

    const user = await db.orm.public.User
      .where({ id: decoded.userId })
      .first();

    if (!user || user.tokenVersion !== decoded.tokenVersion) {
      return res.status(401).json({
        status: 'error',
        message: 'Platform admin session is invalid or expired',
      });
    }

    const allowedEmails = getPlatformAdminEmails();
    const userEmail = String(user.email || '').toLowerCase();

    if (!allowedEmails.includes(userEmail)) {
      return res.status(403).json({
        status: 'error',
        message: 'Platform admin access is not authorized',
      });
    }

    req.platformAdmin = {
      userId: user.id,
      email: user.email,
      name: user.name,
    };

    return next();
  } catch (error) {
    if (
      error.name === 'JsonWebTokenError' ||
      error.name === 'TokenExpiredError' ||
      error.name === 'NotBeforeError'
    ) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid or expired platform admin token',
      });
    }

    console.error('Platform admin authentication error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'An error occurred during platform admin authentication',
    });
  }
}
