import { rateLimit } from 'express-rate-limit';

// ========================================
// RATE LIMITERS
// ========================================

/**
 * Limiter for the /login endpoint.
 * Allows 5 failed attempts per 15 minutes.
 * Successful logins are not counted.
 */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5,
  skipSuccessfulRequests: true, // Only count failed attempts
  standardHeaders: true, // Return standard `RateLimit-*` headers
  legacyHeaders: false, // Disable legacy `X-RateLimit-*` headers

  message: {
    status: 'error',
    message: 'لقد تجاوزت عدد محاولات تسجيل الدخول المسموح بها. يرجى المحاولة مرة أخرى بعد 15 دقيقة.',
  },
});

/**
 * Limiter for the /register endpoint.
 * Allows 3 registrations per hour from the same IP.
 */
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    status: 'error',
    message: 'لقد تجاوزت عدد محاولات إنشاء الحساب المسموح بها. يرجى المحاولة مرة أخرى بعد ساعة.',
  },
});

/**
 * General limiter for all auth routes.
 * Prevents abuse of other endpoints like /refresh and /me.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    status: 'error',
    message: 'طلبات كثيرة جداً. يرجى المحاولة مرة أخرى لاحقاً.',
  },
});

/**
 * Limiter for the /forgot-password endpoint.
 * Allows 3 requests per hour per IP.
 */
export const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    status: 'error',
    message: 'لقد تجاوزت عدد محاولات إعادة التعيين. حاول بعد ساعة.',
  },
});