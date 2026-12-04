import express from 'express';
import {
  createLostFoundItem,
  deleteLostFoundItem,
  getLostFoundItems,
  requestLostFoundClaim,
  updateLostFoundStatus,
  verifyLostFoundClaim,
} from '../controller/lostFoundController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(protect);
router.get('/', getLostFoundItems);
router.post('/', createLostFoundItem);
router.post('/:id/claim', requestLostFoundClaim);
router.patch('/:id/claim-verify', authorizeRoles('staff', 'admin'), verifyLostFoundClaim);
router.patch('/:id/status', updateLostFoundStatus);
router.delete('/:id', deleteLostFoundItem);

export default router;
