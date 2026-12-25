import { Router } from 'express';

import {
  listSales,
  getSale,
  getSaleSummary,
  createSale,
  deleteSale,
} from '../controllers/saleController.js';

import { authenticateToken } from '../middleware/auth.js';
import { requireActiveSubscription } from '../middleware/requireActiveSubscription.js';

const router = Router();

router.use(authenticateToken);
router.use(requireActiveSubscription);

router.get('/', listSales);
router.get('/:id/summary', getSaleSummary);
router.get('/:id', getSale);
router.post('/', createSale);
router.delete('/:id', deleteSale);

export default router;