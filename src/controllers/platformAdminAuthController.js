import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '../prisma/db.ts';

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(256),
});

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

export async function platformAdminLogin(req, res) {
  try {
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid login data',
      });
    }

    const email = validation.data.email.toLowerCase();
    const password = validation.data.password;

    const allowedEmails = getPlatformAdminEmails();

    if (!allowedEmails.includes(email)) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
      });
    }

    const user = await db.orm.public.User
      .where({ email })
      .first();

    if (!user) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
      });
    }

    const passwordMatches = await argon2.verify(
      user.password,
      password
    );

    if (!passwordMatches) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
      });
    }

    const accessToken = jwt.sign(
      {
        userId: user.id,
        tokenVersion: user.tokenVersion,
        type: 'platform_admin_access',
      },
      getJwtSecret(),
      { expiresIn: '15m' }
    );

    return res.status(200).json({
      status: 'success',
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error('Platform admin login error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'An error occurred during platform admin login',
    });
  }
}
