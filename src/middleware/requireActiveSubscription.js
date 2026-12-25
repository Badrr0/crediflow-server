import { db } from '../prisma/db.ts';

export async function requireActiveSubscription(req, res, next) {
  try {
    const workspaceId = req.user?.workspaceId;

    if (!workspaceId) {
      return res.status(401).json({
        status: 'error',
        message: 'Workspace authentication is required.',
      });
    }

    const now = new Date();

    const subscriptions = await db.orm.public.Subscription
      .where({
        workspaceId,
        status: 'ACTIVE',
      })
      .orderBy((fields) => fields.startDate.desc())
      .all()
      .toArray();

    const activeSubscription = subscriptions.find((subscription) => {
      const startDate = subscription.startDate
        ? new Date(subscription.startDate)
        : null;

      const endDate = subscription.endDate
        ? new Date(subscription.endDate)
        : null;

      return (
        startDate &&
        endDate &&
        !Number.isNaN(startDate.getTime()) &&
        !Number.isNaN(endDate.getTime()) &&
        startDate <= now &&
        endDate > now
      );
    });

    if (!activeSubscription) {
      return res.status(403).json({
        status: 'error',
        code: 'SUBSCRIPTION_REQUIRED',
        message: 'An active subscription is required to use this feature.',
      });
    }

    req.subscription = activeSubscription;

    return next();
  } catch (error) {
    console.error('Subscription middleware error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Unable to verify subscription status.',
    });
  }
}