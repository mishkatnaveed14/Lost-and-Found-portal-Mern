import crypto from 'crypto';

const EVIDENCE_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getEvidenceSigningSecret() {
  return (
    process.env.FILE_SIGNING_SECRET?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    EVIDENCE_FALLBACK_SECRET
  );
}

/**
 * Detect actual file type from magic bytes (file header signature).
 * Returns canonical MIME type & type category, or null if invalid.
 */
export function inspectFileMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', kind: 'image', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', kind: 'image', ext: 'png' };
  }

  // GIF: GIF87a or GIF89a
  if (buffer.length >= 6) {
    const hdr = buffer.subarray(0, 6).toString('ascii');
    if (hdr === 'GIF87a' || hdr === 'GIF89a') {
      return { mime: 'image/gif', kind: 'image', ext: 'gif' };
    }
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', kind: 'image', ext: 'webp' };
  }

  // PDF: %PDF- (allow optional leading whitespace/BOM in first 8 bytes)
  const headSlice = buffer.subarray(0, Math.min(16, buffer.length)).toString('latin1');
  if (/^\s*%PDF-/.test(headSlice)) {
    return { mime: 'application/pdf', kind: 'pdf', ext: 'pdf' };
  }

  return null;
}

/**
 * Strip EXIF, GPS, XMP, IPTC, and comment metadata segments from JPEG buffers.
 */
function stripJpegMetadata(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return buffer;

  const chunks = [buffer.subarray(0, 2)]; // SOI (FFD8)
  let offset = 2;

  while (offset < buffer.length - 1) {
    if (buffer[offset] !== 0xff) break;

    // Skip padding FF bytes
    while (offset < buffer.length - 1 && buffer[offset + 1] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length - 1) break;

    const marker = buffer[offset + 1];

    // SOS (Start of Scan, 0xDA) or EOI (0xD9): copy remainder of compressed image stream verbatim
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(buffer.subarray(offset));
      return Buffer.concat(chunks);
    }

    // Standalone markers without length (RST0..RST7, TEM)
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0x00) {
      chunks.push(buffer.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }

    if (offset + 4 > buffer.length) break;
    const segLen = buffer.readUInt16BE(offset + 2);
    if (segLen < 2 || offset + 2 + segLen > buffer.length) break;

    // Drop APP1 (EXIF/XMP: 0xE1), APP2..APP15 except ICC/Adobe if not APP1/APP13, COM (0xFE)
    const shouldStrip =
      marker === 0xe1 || // EXIF / XMP
      marker === 0xed || // IPTC / Photoshop
      marker === 0xfe || // Comment
      (marker >= 0xe3 && marker <= 0xec); // Other application metadata blocks

    if (!shouldStrip) {
      chunks.push(buffer.subarray(offset, offset + 2 + segLen));
    }
    offset += 2 + segLen;
  }

  return buffer;
}

/**
 * Strip eXIf, tEXt, zTXt, iTXt, tIME metadata chunks from PNG buffers.
 */
function stripPngMetadata(buffer) {
  if (buffer.length < 8) return buffer;
  const STRIP_TYPES = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
  const chunks = [buffer.subarray(0, 8)];
  let offset = 8;

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const totalChunkLen = 12 + length;
    if (offset + totalChunkLen > buffer.length) {
      return buffer;
    }
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    if (!STRIP_TYPES.has(type)) {
      chunks.push(buffer.subarray(offset, offset + totalChunkLen));
    }
    offset += totalChunkLen;
    if (type === 'IEND') break;
  }

  return Buffer.concat(chunks);
}

/**
 * Strip EXIF and XMP chunks from WebP RIFF containers.
 */
function stripWebpMetadata(buffer) {
  if (buffer.length < 12) return buffer;
  const chunks = [];
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const totalLen = 8 + paddedSize;
    if (offset + totalLen > buffer.length) {
      return buffer;
    }

    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      const chunkBuf = Buffer.from(buffer.subarray(offset, offset + totalLen));
      if (fourcc === 'VP8X' && chunkBuf.length >= 12) {
        // Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) feature flags in VP8X header
        chunkBuf[8] = chunkBuf[8] & ~0x0c;
      }
      chunks.push(chunkBuf);
    }
    offset += totalLen;
  }

  const payload = Buffer.concat(chunks);
  const out = Buffer.allocUnsafe(12 + payload.length);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(4 + payload.length, 4);
  out.write('WEBP', 8, 'ascii');
  payload.copy(out, 12);
  return out;
}

export function stripImageExifMetadata(buffer, detectedMime) {
  try {
    if (detectedMime === 'image/jpeg') return stripJpegMetadata(buffer);
    if (detectedMime === 'image/png') return stripPngMetadata(buffer);
    if (detectedMime === 'image/webp') return stripWebpMetadata(buffer);
  } catch {
    // Return original buffer if malformed structure prevents clean rewrite
  }
  return buffer;
}

/**
 * Sign a private complaint/evidence reference into a short-lived server URL.
 */
export function buildSignedEvidenceUrl({ assetRef, viewerId = '', ttlSeconds = 900 }) {
  if (!assetRef || typeof assetRef !== 'string') return '';
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${assetRef}|${viewerId}|${exp}`;
  const sig = crypto
    .createHmac('sha256', getEvidenceSigningSecret())
    .update(payload)
    .digest('hex');

  const params = new URLSearchParams({
    ref: assetRef,
    uid: String(viewerId),
    exp: String(exp),
    sig,
  });
  return `/api/uploads/evidence?${params.toString()}`;
}

export function verifySignedEvidenceParams({ ref, uid = '', exp, sig }) {
  if (!ref || !exp || !sig) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', getEvidenceSigningSecret())
    .update(`${ref}|${uid}|${expNum}`)
    .digest('hex');

  const a = Buffer.from(String(sig));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
