
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '../prisma/db.ts';

// ========================================
// VALIDATION SCHEMAS
// ========================================

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  workspaceName: z.string().trim().min(2).max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
  workspaceId: z.number().int().positive().optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(255),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

// ========================================
// JWT CONFIGURATION
// ========================================

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      'JWT_SECRET must contain at least 32 characters'
    );
  }

  return secret;
}

function createAccessToken(user, workspaceId, secret) {
  return jwt.sign(
    {
      userId: user.id,
      workspaceId,
      tokenVersion: user.tokenVersion,
      type: 'access',
    },
    secret,
    {
      expiresIn: '15m',
    }
  );
}

function createRefreshToken(user, workspaceId, secret) {
  return jwt.sign(
    {
      userId: user.id,
      workspaceId,
      tokenVersion: user.tokenVersion,
      type: 'refresh',
    },
    secret,
    {
      expiresIn: '7d',
    }
  );
}

// ========================================
// REGISTER
// ========================================

export async function register(req, res) {
  try {
    const jwtSecret = getJwtSecret();

    const validation = registerSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات التسجيل غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { name, password, workspaceName } = validation.data;
    const email = validation.data.email.toLowerCase();

    const existingUser = await db.orm.public.User
      .where({ email })
      .first();

    if (existingUser) {
      return res.status(409).json({
        status: 'error',
        message: 'هذا البريد الإلكتروني مستخدم بالفعل',
      });
    }

    const hashedPassword = await argon2.hash(password);

    const result = await db.transaction(async (tx) => {
      const user = await tx.orm.public.User.create({
        name,
        email,
        password: hashedPassword,
      });

      const workspace = await tx.orm.public.Workspace.create({
        name: workspaceName,
      });

      const membership = await tx.orm.public.Membership.create({
        userId: user.id,
        workspaceId: workspace.id,
        role: 'owner',
      });

      // Create an initial pending subscription for the workspace.
      const subscription = await tx.orm.public.Subscription.create({
        workspaceId: workspace.id,
        status: 'PENDING',
        updatedAt: new Date(),
      });

      return {
        user,
        workspace,
        membership,
        subscription,
      };
    });

    const accessToken = createAccessToken(
      result.user,
      result.workspace.id,
      jwtSecret
    );

    const refreshToken = createRefreshToken(
      result.user,
      result.workspace.id,
      jwtSecret
    );

    return res.status(201).json({
      status: 'success',
      message: 'تم إنشاء الحساب والمتجر بنجاح',
      accessToken,
      refreshToken,
      user: {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
      },
      workspace: {
        id: result.workspace.id,
        name: result.workspace.name,
        currency: result.workspace.currency,
        role: result.membership.role,
      },
    });
  } catch (error) {
    console.error('Register error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء إنشاء الحساب',
    });
  }
}

// ========================================
// LOGIN
// ========================================

export async function login(req, res) {
  try {
    const jwtSecret = getJwtSecret();

    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات الدخول غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { password, workspaceId } = validation.data;
    const email = validation.data.email.toLowerCase();

    const user = await db.orm.public.User
      .where({ email })
      .first();

    if (!user || !(await argon2.verify(user.password, password))) {
      return res.status(401).json({
        status: 'error',
        message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة',
      });
    }

    const memberships = await db.orm.public.Membership
      .where({ userId: user.id })
      .all()
      .toArray();

    if (memberships.length === 0) {
      return res.status(403).json({
        status: 'error',
        message: 'لا يوجد متجر مرتبط بهذا الحساب',
      });
    }

    let membership;

    if (workspaceId !== undefined) {
      membership = memberships.find(
        (item) => item.workspaceId === workspaceId
      );

      if (!membership) {
        return res.status(403).json({
          status: 'error',
          message: 'ليس لديك صلاحية الدخول إلى هذا المتجر',
        });
      }
    } else {
      if (memberships.length > 1) {
        return res.status(409).json({
          status: 'error',
          message: 'يرجى تحديد المتجر الذي تريد الدخول إليه',
          workspaces: memberships.map((item) => ({
            workspaceId: item.workspaceId,
            role: item.role,
          })),
        });
      }

      membership = memberships[0];
    }

    const accessToken = createAccessToken(
      user,
      membership.workspaceId,
      jwtSecret
    );

    const refreshToken = createRefreshToken(
      user,
      membership.workspaceId,
      jwtSecret
    );

    return res.status(200).json({
      status: 'success',
      message: 'تم تسجيل الدخول بنجاح',
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      workspace: {
        id: membership.workspaceId,
        role: membership.role,
      },
    });
  } catch (error) {
    console.error('Login error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء تسجيل الدخول',
    });
  }
}

// ========================================
// REFRESH TOKEN
// ========================================

export async function refresh(req, res) {
  try {
    const jwtSecret = getJwtSecret();

    const validation = refreshSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات التجديد غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { refreshToken } = validation.data;

    let decoded;

    try {
      decoded = jwt.verify(refreshToken, jwtSecret);
    } catch (error) {
      if (
        error.name === 'JsonWebTokenError' ||
        error.name === 'TokenExpiredError' ||
        error.name === 'NotBeforeError' ||
        error.name === 'SyntaxError'
      ) {
        return res.status(401).json({
          status: 'error',
          message: 'رمز التحديث غير صالح أو منتهي الصلاحية',
        });
      }

      throw error;
    }

    if (decoded.type !== 'refresh') {
      return res.status(401).json({
        status: 'error',
        message: 'الرمز المُقدم ليس رمز تحديث',
      });
    }

    const user = await db.orm.public.User
      .where({ id: decoded.userId })
      .first();

    if (!user) {
      return res.status(401).json({
        status: 'error',
        message: 'المستخدم غير موجود',
      });
    }

    if (user.tokenVersion !== decoded.tokenVersion) {
      return res.status(401).json({
        status: 'error',
        message: 'رمز التحديث غير صالح أو تم إبطاله',
      });
    }

    const membership = await db.orm.public.Membership
      .where({
        userId: user.id,
        workspaceId: decoded.workspaceId,
      })
      .first();

    if (!membership) {
      return res.status(403).json({
        status: 'error',
        message: 'ليس لديك صلاحية الوصول إلى هذا المتجر',
      });
    }

    const accessToken = createAccessToken(
      user,
      membership.workspaceId,
      jwtSecret
    );

    return res.status(200).json({
      status: 'success',
      message: 'تم تجديد رمز الدخول بنجاح',
      accessToken,
    });
  } catch (error) {
    console.error('Refresh error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء تجديد رمز الدخول',
    });
  }
}

// ========================================
// LOGOUT
// ========================================

export async function logout(req, res) {
  try {
    const userId = req.user.userId;

    const user = await db.orm.public.User
      .where({ id: userId })
      .first();

    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'المستخدم غير موجود',
      });
    }

    await db.orm.public.User
      .where({ id: userId })
      .updateFirst({
        tokenVersion: user.tokenVersion + 1,
      });

    return res.status(200).json({
      status: 'success',
      message: 'تم تسجيل الخروج بنجاح',
    });
  } catch (error) {
    console.error('Logout error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء تسجيل الخروج',
    });
  }
}

// ========================================
// GET ME
// ========================================

export async function getMe(req, res) {
  try {
    const user = await db.orm.public.User
      .where({ id: req.user.userId })
      .first();

    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'المستخدم غير موجود',
      });
    }

    const membership = await db.orm.public.Membership
      .where({
        userId: user.id,
        workspaceId: req.user.workspaceId,
      })
      .first();

    if (!membership) {
      return res.status(403).json({
        status: 'error',
        message: 'ليس لديك صلاحية الوصول إلى هذا المتجر',
      });
    }

    const workspace = await db.orm.public.Workspace
      .where({ id: membership.workspaceId })
      .first();

    if (!workspace) {
      return res.status(404).json({
        status: 'error',
        message: 'المتجر غير موجود',
      });
    }

    return res.status(200).json({
      status: 'success',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      workspace: {
        id: workspace.id,
        name: workspace.name,
        currency: workspace.currency,
        role: membership.role,
      },
    });
  } catch (error) {
    console.error('GetMe error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء جلب بيانات الحساب',
    });
  }
}

// ========================================
// CHANGE PASSWORD
// ========================================

export async function changePassword(req, res) {
  try {
    const userId = req.user.userId;

    const validation = changePasswordSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { currentPassword, newPassword } = validation.data;

    const user = await db.orm.public.User
      .where({ id: userId })
      .first();

    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'المستخدم غير موجود',
      });
    }

    const isValid = await argon2.verify(
      user.password,
      currentPassword
    );

    if (!isValid) {
      return res.status(401).json({
        status: 'error',
        message: 'كلمة المرور الحالية غير صحيحة',
      });
    }

    const hashedPassword = await argon2.hash(newPassword);

    await db.orm.public.User
      .where({ id: userId })
      .updateFirst({
        password: hashedPassword,
        tokenVersion: user.tokenVersion + 1,
      });

    return res.status(200).json({
      status: 'success',
      message: 'تم تغيير كلمة المرور بنجاح. يرجى تسجيل الدخول مرة أخرى.',
    });
  } catch (error) {
    console.error('ChangePassword error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء تغيير كلمة المرور',
    });
  }
}

// ========================================
// FORGOT PASSWORD
// ========================================

export async function forgotPassword(req, res) {
  try {
    const validation = forgotPasswordSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const email = validation.data.email.toLowerCase();

    const user = await db.orm.public.User
      .where({ email })
      .first();

    if (!user) {
      return res.status(200).json({
        status: 'success',
        message: 'إذا كان البريد مسجلاً، ستصلك تعليمات إعادة التعيين',
      });
    }

    const token = Math.floor(
      100000 + Math.random() * 900000
    ).toString();

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    const oldResets = await db.orm.public.PasswordReset
      .where({ userId: user.id })
      .all()
      .toArray();

    for (const old of oldResets) {
      if (!old.usedAt) {
        await db.orm.public.PasswordReset
          .where({ id: old.id })
          .deleteFirst();
      }
    }

    await db.orm.public.PasswordReset.create({
      userId: user.id,
      token,
      expiresAt,
    });

    const isProduction = process.env.NODE_ENV === 'production';

    console.log(
      `[PASSWORD RESET] Email: ${email} | Token: ${token}`
    );

    return res.status(200).json({
      status: 'success',
      message: 'إذا كان البريد مسجلاً، ستصلك تعليمات إعادة التعيين',
      ...(isProduction ? {} : { devToken: token }),
    });
  } catch (error) {
    console.error('ForgotPassword error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء إرسال طلب إعادة التعيين',
    });
  }
}

// ========================================
// RESET PASSWORD
// ========================================

export async function resetPassword(req, res) {
  try {
    const validation = resetPasswordSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { token, newPassword } = validation.data;

    const reset = await db.orm.public.PasswordReset
      .where({ token })
      .first();

    if (!reset) {
      return res.status(400).json({
        status: 'error',
        message: 'رمز إعادة التعيين غير صالح',
      });
    }

    if (reset.usedAt) {
      return res.status(400).json({
        status: 'error',
        message: 'تم استخدام هذا الرمز بالفعل',
      });
    }

    if (new Date(reset.expiresAt) < new Date()) {
      return res.status(400).json({
        status: 'error',
        message: 'انتهت صلاحية الرمز. يرجى طلب رمز جديد',
      });
    }

    const user = await db.orm.public.User
      .where({ id: reset.userId })
      .first();

    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'المستخدم غير موجود',
      });
    }

    const hashedPassword = await argon2.hash(newPassword);

    await db.orm.public.User
      .where({ id: user.id })
      .updateFirst({
        password: hashedPassword,
        tokenVersion: user.tokenVersion + 1,
      });

    await db.orm.public.PasswordReset
      .where({ id: reset.id })
      .updateFirst({
        usedAt: new Date(),
      });

    return res.status(200).json({
      status: 'success',
      message: 'تم إعادة تعيين كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.',
    });
  } catch (error) {
    console.error('ResetPassword error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء إعادة تعيين كلمة المرور',
    });
  }
}
