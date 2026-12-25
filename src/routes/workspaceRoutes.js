import { Router } from 'express';

import {
  getWorkspace,
  updateWorkspace,
} from '../controllers/workspaceController.js';

import { authenticateToken } from '../middleware/auth.js';
import { requireActiveSubscription } from '../middleware/requireActiveSubscription.js';

const router = Router();

router.use(authenticateToken);

// Available even when subscription is pending or expired.
router.get('/', getWorkspace);

// Updating workspace requires an active subscription.
router.put('/', requireActiveSubscription, updateWorkspace);

export default router;