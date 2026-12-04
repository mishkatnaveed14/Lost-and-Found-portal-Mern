import {
  getSignedCloudinaryAssetUrl,
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
} from '../config/cloudinary.js';
import {
  buildSignedEvidenceUrl,
  inspectFileMagicBytes,
  stripImageExifMetadata,
  verifySignedEvidenceParams,
} from '../utils/fileSecurity.js';

export async function uploadMedia(req, res, next) {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Please attach an image or PDF file.' });
    }

    const detected = inspectFileMagicBytes(req.file.buffer);
    if (!detected) {
      return res.status(400).json({
        message: 'Invalid or unrecognized file signature. Only valid JPG, PNG, WebP, GIF, and PDF files are permitted.',
      });
    }

    const declaredMime = req.file.mimetype === 'image/jpg' ? 'image/jpeg' : req.file.mimetype;
    if (declaredMime !== detected.mime) {
      return res.status(400).json({
        message: 'File contents do not match the declared file type.',
      });
    }

    const isPdf = detected.kind === 'pdf';
    const attachmentType = isPdf ? 'pdf' : 'image';
    const sanitizedBuffer = isPdf
      ? req.file.buffer
      : stripImageExifMetadata(req.file.buffer, detected.mime);

    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        message: 'Cloudinary credentials are not configured on the server.',
      });
    }

    const purpose = req.query.purpose === 'complaint' || req.body?.purpose === 'complaint' ? 'complaint' : 'general';
    const isPrivateEvidence = purpose === 'complaint';

    const result = await uploadBufferToCloudinary(sanitizedBuffer, {
      folder: isPrivateEvidence ? 'campusgrid/evidence' : 'campusgrid',
      resourceType: isPdf ? 'raw' : 'image',
      filename: req.file.originalname,
      accessType: isPrivateEvidence ? 'authenticated' : 'upload',
    });

    if (isPrivateEvidence) {
      const assetRef = `private:cld:${attachmentType}:${result.public_id}`;
      const signedUrl = buildSignedEvidenceUrl({
        assetRef,
        viewerId: req.user._id.toString(),
        ttlSeconds: 900,
      });
      return res.status(201).json({
        url: signedUrl,
        publicId: assetRef,
        attachmentType,
        originalName: req.file.originalname,
        bytes: sanitizedBuffer.length,
        exifStripped: !isPdf,
        privateEvidence: true,
      });
    }

    return res.status(201).json({
      url: result.secure_url,
      publicId: result.public_id,
      attachmentType,
      originalName: req.file.originalname,
      bytes: sanitizedBuffer.length,
      exifStripped: !isPdf,
      privateEvidence: false,
    });
  } catch (err) {
    return next(err);
  }
}

export async function servePrivateEvidence(req, res, next) {
  try {
    const ref = typeof req.query.ref === 'string' ? req.query.ref : '';
    const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
    const exp = typeof req.query.exp === 'string' ? req.query.exp : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

    if (!verifySignedEvidenceParams({ ref, uid, exp, sig })) {
      return res.status(403).json({ message: 'Signed evidence link is invalid or expired.' });
    }

    if (!ref.startsWith('private:cld:')) {
      return res.status(400).json({ message: 'Invalid private asset reference.' });
    }

    const parts = ref.split(':');
    const kind = parts[2] === 'pdf' ? 'raw' : 'image';
    const publicId = parts.slice(3).join(':');
    if (!publicId) {
      return res.status(400).json({ message: 'Malformed asset identifier.' });
    }

    const signedUpstream = getSignedCloudinaryAssetUrl(publicId, {
      resourceType: kind,
      ttlSeconds: 180,
    });
    if (!signedUpstream) {
      return res.status(503).json({ message: 'Media storage is unavailable.' });
    }

    const upstream = await fetch(signedUpstream);
    if (!upstream.ok) {
      return res.status(404).json({ message: 'Evidence attachment not found.' });
    }

    const arrayBuf = await upstream.arrayBuffer();
    const contentType = upstream.headers.get('content-type') || (kind === 'raw' ? 'application/pdf' : 'image/jpeg');

    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Disposition', 'inline');
    return res.send(Buffer.from(arrayBuf));
  } catch (err) {
    return next(err);
  }
}
