import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { db } from '../prisma/db.ts';

const router = Router();

router.use(authenticateToken);

function getEffectiveStatus(subscription, now = new Date()) {
  if (subscription.status === 'PENDING') {
    return 'PENDING';
  }

  if (subscription.status !== 'ACTIVE') {
    return subscription.status;
  }

  const startDate = subscription.startDate
    ? new Date(subscription.startDate)
    : null;

  const endDate = subscription.endDate
    ? new Date(subscription.endDate)
    : null;

  if (
    !startDate ||
    !endDate ||
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime())
  ) {
    return 'INVALID';
  }

  if (startDate > now) {
    return 'SCHEDULED';
  }

  if (endDate <= now) {
    return 'EXPIRED';
  }

  return 'ACTIVE';
}

// GET /api/subscriptions/current
router.get('/current', async (req, res) => {
  try {
    const workspaceId = req.user.workspaceId;

    const workspace = await db.orm.public.Workspace
      .where({ id: workspaceId })
      .first();

    if (!workspace) {
      return res.status(404).json({
        status: 'error',
        message: 'Workspace not found.',
      });
    }

    const subscriptions = await db.orm.public.Subscription
      .where({ workspaceId })
      .orderBy((fields) => fields.createdAt.desc())
      .all()
      .toArray();

    const now = new Date();

    const activeSubscription = subscriptions.find(
      (subscription) =>
        getEffectiveStatus(subscription, now) === 'ACTIVE'
    );

    const scheduledSubscription = subscriptions
      .filter(
        (subscription) =>
          getEffectiveStatus(subscription, now) === 'SCHEDULED'
      )
      .sort(
        (a, b) =>
          new Date(a.startDate).getTime() -
          new Date(b.startDate).getTime()
      )[0];

    const pendingSubscription = subscriptions.find(
      (subscription) =>
        subscription.status === 'PENDING'
    );

    const previousOrCurrentSubscription = subscriptions.find(
      (subscription) => {
        if (!subscription.startDate) {
          return false;
        }

        const startDate = new Date(subscription.startDate);

        return (
          !Number.isNaN(startDate.getTime()) &&
          startDate <= now
        );
      }
    );

    const subscription =
      activeSubscription ||
      scheduledSubscription ||
      pendingSubscription ||
      previousOrCurrentSubscription ||
      subscriptions[0] ||
      null;

    return res.json({
      status: 'success',
      workspace,
      subscription: subscription
        ? {
            ...subscription,
            effectiveStatus: getEffectiveStatus(subscription, now),
          }
        : null,
      hasActiveSubscription: Boolean(activeSubscription),
      historySupported: true,
    });
  } catch (error) {
    console.error('Current subscription error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Unable to retrieve current subscription.',
    });
  }
});

// GET /api/subscriptions/history
router.get('/history', async (req, res) => {
  try {
    const workspaceId = req.user.workspaceId;

    const subscriptions = await db.orm.public.Subscription
      .where({ workspaceId })
      .orderBy((fields) => fields.createdAt.desc())
      .all()
      .toArray();

    const now = new Date();

    const items = subscriptions.map((subscription) => ({
      ...subscription,
      effectiveStatus: getEffectiveStatus(subscription, now),
    }));

    return res.json({
      status: 'success',
      workspaceId,
      total: items.length,
      items,
    });
  } catch (error) {
    console.error('Subscription history error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Unable to retrieve subscription history.',
    });
  }
});

export default router;