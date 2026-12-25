
import { Router } from 'express';

import {
  listPayments,
  createPayment,
  deletePayment,
} from '../controllers/paymentController.js';

import { authenticateToken } from '../middleware/auth.js';

const router = Router();

router.use(authenticateToken);

router.get('/', listPayments);
router.post('/', createPayment);
router.delete('/:id', deletePayment);

export default router;
