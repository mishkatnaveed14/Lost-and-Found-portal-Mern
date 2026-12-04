import express from 'express';
import { servePrivateEvidence, uploadMedia } from '../controller/uploadController.js';
import { protect } from '../middleware/authMiddleware.js';
import { uploadSingleMedia } from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.get('/evidence', servePrivateEvidence);
router.post('/', protect, uploadSingleMedia, uploadMedia);

export default router;
