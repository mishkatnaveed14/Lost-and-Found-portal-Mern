import express from 'express';
import {
  createVolunteerEvent,
  deleteVolunteer,
  deleteVolunteerEvent,
  getVolunteerEvents,
  getVolunteers,
  registerVolunteer,
  updateVolunteerStatus,
} from '../controller/volunteerController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(protect);
router.get('/events', getVolunteerEvents);
router.post('/events', authorizeRoles('admin', 'staff'), createVolunteerEvent);
router.delete('/events/:id', authorizeRoles('admin'), deleteVolunteerEvent);
router.get('/', getVolunteers);
router.post('/', registerVolunteer);
router.patch('/:id/status', authorizeRoles('admin'), updateVolunteerStatus);
router.delete('/:id', deleteVolunteer);

export default router;
