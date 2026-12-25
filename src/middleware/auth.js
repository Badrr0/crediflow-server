import jwt from 'jsonwebtoken';
import { db } from '../prisma/db.ts';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters');
  }

  return secret;
}

export async function authenticateToken(req, res, next) {
  try {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
      return res.status(401).json({
        status: 'error',
        message: 'يجب تسجيل الدخول للوصول إلى هذه الصفحة',
      });
    }

    const token = authorization.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        status: 'error',
        message: 'رمز الدخول غير موجود',
      });
    }

    const decoded = jwt.verify(token, getJwtSecret());

    if (
      typeof decoded !== 'object' ||
      !Number.isInteger(decoded.userId) ||
      !Number.isInteger(decoded.workspaceId) ||
      decoded.type !== 'access'
    ) {
      return res.status(401).json({
        status: 'error',
        message: 'رمز الدخول غير صالح',
      });
    }

    // Verify membership exists
    const membership = await db.orm.public.Membership
      .where({
        userId: decoded.userId,
        workspaceId: decoded.workspaceId,
      })
      .first();

    if (!membership) {
      return res.status(403).json({
        status: 'error',
        message: 'ليس لديك صلاحية الوصول إلى هذا المتجر',
      });
    }

    // Verify tokenVersion (invalidate after logout)
    const user = await db.orm.public.User
      .where({ id: decoded.userId })
      .first();

    if (!user || user.tokenVersion !== decoded.tokenVersion) {
      return res.status(401).json({
        status: 'error',
        message: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مرة أخرى',
      });
    }

    req.user = {
      userId: decoded.userId,
      workspaceId: decoded.workspaceId,
      role: membership.role,
      tokenVersion: decoded.tokenVersion,
    };

    return next();

  } catch (error) {
    if (error.name === 'JsonWebTokenError' ||
        error.name === 'TokenExpiredError' ||
        error.name === 'NotBeforeError' ||
        error.name === 'SyntaxError') {
      return res.status(401).json({
        status: 'error',
        message: 'رمز الدخول غير صالح أو منتهي الصلاحية',
      });
    }

    console.error('Authentication error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء التحقق من الهوية',
    });
  }
}