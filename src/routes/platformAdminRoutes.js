
import { Router } from 'express';
import { db } from '../prisma/db.ts';
import { platformAdminLogin } from '../controllers/platformAdminAuthController.js';
import { authenticatePlatformAdmin } from '../middleware/platformAdminAuth.js';
import { loginLimiter } from '../middleware/rateLimit.js';

const router = Router();

const DEFAULT_DURATION_DAYS = 31;
const DEFAULT_PRICE = 150;
const DEFAULT_CURRENCY = 'MAD';

// ========================================
// HELPERS
// ========================================

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function isValidId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0;
}

function isValidSubscriptionPeriod(subscription) {
  if (
    subscription.status !== 'ACTIVE' ||
    !subscription.startDate ||
    !subscription.endDate
  ) {
    return false;
  }

  const start = new Date(subscription.startDate);
  const end = new Date(subscription.endDate);

  return (
    !Number.isNaN(start.getTime()) &&
    !Number.isNaN(end.getTime()) &&
    end > start
  );
}

async function getWorkspaceOwner(workspaceId, client = db) {
  const memberships = await client.orm.public.Membership
    .where({ workspaceId, role: 'owner' })
    .all()
    .toArray();

  if (memberships.length === 0) return null;

  const user = await client.orm.public.User
    .where({ id: memberships[0].userId })
    .first();

  if (!user) return null;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
  };
}

// ========================================
// PUBLIC ADMIN AUTHENTICATION
// ========================================

router.post('/login', loginLimiter, platformAdminLogin);

// ========================================
// PROTECTED ROUTES
// ========================================

router.use(authenticatePlatformAdmin);

router.get('/me', (req, res) => {
  return res.status(200).json({
    status: 'success',
    user: req.platformAdmin,
  });
});

// ========================================
// GET ALL STORES
// ========================================

router.get('/stores', async (req, res) => {
  try {
    const stores = await db.orm.public.Workspace.all().toArray();

    const result = await Promise.all(
      stores.map(async (store) => ({
        id: store.id,
        name: store.name,
        currency: store.currency,
        createdAt: store.createdAt,
        updatedAt: store.updatedAt,
        owner: await getWorkspaceOwner(store.id),
      }))
    );

    return res.status(200).json({
      status: 'success',
      count: result.length,
      stores: result,
    });
  } catch (error) {
    console.error('Admin list stores error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Unable to retrieve stores',
    });
  }
});

// ========================================
// GET ALL SUBSCRIPTIONS
// ========================================

router.get('/subscriptions', async (req, res) => {
  try {
    const subscriptions = await db.orm.public.Subscription
      .all()
      .toArray();

    const items = await Promise.all(
      subscriptions.map(async (subscription) => {
        const workspace = await db.orm.public.Workspace
          .where({ id: subscription.workspaceId })
          .first();

        return {
          ...subscription,
          workspace: workspace
            ? {
                id: workspace.id,
                name: workspace.name,
                currency: workspace.currency,
              }
            : null,
          owner: await getWorkspaceOwner(subscription.workspaceId),
        };
      })
    );

    return res.status(200).json({
      status: 'success',
      count: items.length,
      items,
    });
  } catch (error) {
    console.error('Admin list subscriptions error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Unable to retrieve subscriptions',
    });
  }
});

// ========================================
// ACTIVATE INITIAL PENDING SUBSCRIPTION
// ========================================

router.post('/subscriptions/:id/activate', async (req, res) => {
  try {
    const subscriptionId = Number(req.params.id);

    if (!isValidId(subscriptionId)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid subscription ID',
      });
    }

    const result = await db.transaction(async (tx) => {
      const pending = await tx.orm.public.Subscription
        .where({ id: subscriptionId })
        .first();

      if (!pending) return { error: 'NOT_FOUND' };

      const workspace = await tx.orm.public.Workspace
        .where({ id: pending.workspaceId })
        .forUpdate()
        .first();

      if (!workspace) return { error: 'WORKSPACE_NOT_FOUND' };

      const subscription = await tx.orm.public.Subscription
        .where({ id: subscriptionId })
        .first();

      if (!subscription || subscription.status !== 'PENDING') {
        return { error: 'NOT_PENDING' };
      }

      const now = new Date();
      const durationDays =
        subscription.durationDays || DEFAULT_DURATION_DAYS;

      const activated = await tx.orm.public.Subscription
        .where({ id: subscriptionId })
        .updateFirst({
          status: 'ACTIVE',
          startDate: now,
          endDate: addDays(now, durationDays),
          updatedAt: now,
        });

      return { subscription: activated };
    });

    if (result.error === 'NOT_FOUND') {
      return res.status(404).json({
        status: 'error',
        message: 'Subscription not found',
      });
    }

    if (result.error === 'WORKSPACE_NOT_FOUND') {
      return res.status(404).json({
        status: 'error',
        message: 'Workspace not found',
      });
    }

    if (result.error === 'NOT_PENDING') {
      return res.status(409).json({
        status: 'error',
        message: 'Subscription is not pending',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Subscription activated successfully',
      subscription: result.subscription,
    });
  } catch (error) {
    console.error('Admin activate subscription error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Unable to activate subscription',
    });
  }
});

// ========================================
// RENEW WORKSPACE SUBSCRIPTION
// ========================================

router.post(
  '/workspaces/:workspaceId/subscriptions/renew',
  async (req, res) => {
    try {
      const workspaceId = Number(req.params.workspaceId);

      if (!isValidId(workspaceId)) {
        return res.status(400).json({
          status: 'error',
          message: 'Invalid workspace ID',
        });
      }

      const result = await db.transaction(async (tx) => {
        const workspace = await tx.orm.public.Workspace
          .where({ id: workspaceId })
          .forUpdate()
          .first();

        if (!workspace) {
          return { error: 'WORKSPACE_NOT_FOUND' };
        }

        const subscriptions = await tx.orm.public.Subscription
          .where({ workspaceId })
          .all()
          .toArray();

        const now = new Date();

        // Find all valid ACTIVE periods.
        const validPeriods = subscriptions
          .filter(isValidSubscriptionPeriod)
          .sort(
            (a, b) =>
              new Date(a.startDate).getTime() -
              new Date(b.startDate).getTime()
          );

        if (validPeriods.length === 0) {
          return { error: 'NO_VALID_SUBSCRIPTION' };
        }

        // Block renewal if ANY future period already exists.
        const scheduledPeriod = validPeriods.find(
          (item) => new Date(item.startDate) > now
        );

        if (scheduledPeriod) {
          return {
            error: 'RENEWAL_ALREADY_SCHEDULED',
            subscription: scheduledPeriod,
          };
        }

        const latestPeriod = validPeriods.reduce((latest, current) =>
          new Date(current.endDate) > new Date(latest.endDate)
            ? current
            : latest
        );

        const latestEndDate = new Date(latestPeriod.endDate);

        // Preserve remaining days on early renewal.
        // Start immediately if the previous period has expired.
        const startDate =
          latestEndDate > now ? latestEndDate : now;

        const durationDays =
          latestPeriod.durationDays || DEFAULT_DURATION_DAYS;

        const price = latestPeriod.price ?? DEFAULT_PRICE;

        const currency =
          latestPeriod.currency ||
          workspace.currency ||
          DEFAULT_CURRENCY;

        const subscription = await tx.orm.public.Subscription.create({
          workspaceId,
          status: 'ACTIVE',
          price,
          currency,
          durationDays,
          startDate,
          endDate: addDays(startDate, durationDays),
          updatedAt: now,
        });

        return { subscription };
      });

      if (result.error === 'WORKSPACE_NOT_FOUND') {
        return res.status(404).json({
          status: 'error',
          message: 'Workspace not found',
        });
      }

      if (result.error === 'NO_VALID_SUBSCRIPTION') {
        return res.status(409).json({
          status: 'error',
          message: 'No valid subscription exists for renewal',
        });
      }

      if (result.error === 'RENEWAL_ALREADY_SCHEDULED') {
        return res.status(409).json({
          status: '409',
          message: 'A future subscription period is already scheduled',
          subscription: result.subscription,
        });
      }

      return res.status(201).json({
        status: 'success',
        message: 'Subscription renewed successfully',
        subscription: result.subscription,
      });
    } catch (error) {
      console.error('Admin renew subscription error:', error);

      return res.status(500).json({
        status: 'error',
        message: 'Unable to renew subscription',
      });
    }
  }
);

export default router;
