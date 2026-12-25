import { Router } from 'express';
import {
  getWorkspace,
  updateWorkspace,
} from '../controllers/workspaceController.js';
import { authenticateToken } from '../middleware/auth.js';

const router = Router();

router.use(authenticateToken);

router.get('/', getWorkspace);
router.put('/', updateWorkspace);

export default router;