import express from 'express';
import {
  createComplaint,
  deleteComplaint,
  getComplaints,
  updateComplaintStatus,
} from '../controller/complaintController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(protect);
router.get('/', getComplaints);
router.post('/', createComplaint);
router.patch('/:id/status', authorizeRoles('admin'), updateComplaintStatus);
router.delete('/:id', deleteComplaint);

export default router;
