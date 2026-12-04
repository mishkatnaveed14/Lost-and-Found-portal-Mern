import express from 'express';
import { getChatRooms, getRoomMessages, sendMessage } from '../controller/chatController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);
router.get('/rooms', getChatRooms);
router.get('/rooms/:roomId/messages', getRoomMessages);
router.post('/messages', sendMessage);

export default router;
