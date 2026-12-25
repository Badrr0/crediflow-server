import { Router } from 'express';

import {
  getCustomers,
  getCustomer,
  createCustomer,
  updateCustomer,
  deleteCustomer,
} from '../controllers/customerController.js';

import { authenticateToken } from '../middleware/auth.js';

const router = Router();

// All customer routes require authentication
router.use(authenticateToken);

// GET /api/customers
router.get('/', getCustomers);

// GET /api/customers/:id
router.get('/:id', getCustomer);

// POST /api/customers
router.post('/', createCustomer);

// PUT /api/customers/:id
router.put('/:id', updateCustomer);

// DELETE /api/customers/:id
router.delete('/:id', deleteCustomer);

export default router;