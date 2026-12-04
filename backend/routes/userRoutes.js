import express from 'express';
import {
  deleteUser,
  listAuditLogs,
  listChatDirectory,
  listUsers,
  moderateChatUser,
  reviewStaffRequest,
  toggleUserSuspension,
  updateUserRole,
  verifyUserByAdmin,
} from '../controller/userController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(protect);
router.get('/directory', listChatDirectory);
router.get('/audit-logs', authorizeRoles('admin'), listAuditLogs);
router.get('/', authorizeRoles('admin'), listUsers);
router.patch('/:id/role', authorizeRoles('admin'), updateUserRole);
router.patch('/:id/staff-request', authorizeRoles('admin'), reviewStaffRequest);
router.patch('/:id/verify', authorizeRoles('admin'), verifyUserByAdmin);
router.patch('/:id/suspend', authorizeRoles('admin'), toggleUserSuspension);
router.patch('/:id/chat-moderation', authorizeRoles('staff', 'admin'), moderateChatUser);
router.delete('/:id', authorizeRoles('admin'), deleteUser);

export default router;
