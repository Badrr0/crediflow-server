import { Router } from 'express';

import {
  listPayments,
  createPayment,
  deletePayment,
} from '../controllers/paymentController.js';

import { authenticateToken } from '../middleware/auth.js';
import { requireActiveSubscription } from '../middleware/requireActiveSubscription.js';

const router = Router();

router.use(authenticateToken);
router.use(requireActiveSubscription);

router.get('/', listPayments);
router.post('/', createPayment);
router.delete('/:id', deletePayment);

export default router;