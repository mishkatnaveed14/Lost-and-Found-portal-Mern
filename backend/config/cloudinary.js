import { v2 as cloudinary } from 'cloudinary';

const isConfigured =
  Boolean(process.env.CLOUDINARY_CLOUD_NAME) &&
  Boolean(process.env.CLOUDINARY_API_KEY) &&
  Boolean(process.env.CLOUDINARY_API_SECRET);

if (isConfigured) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export function isCloudinaryConfigured() {
  return isConfigured;
}

export function uploadBufferToCloudinary(
  buffer,
  { folder = 'campusgrid', resourceType = 'auto', filename = '', accessType = 'upload' } = {}
) {
  if (!isConfigured) {
    throw new Error('Cloudinary credentials are not configured.');
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType,
        type: accessType,
        public_id: filename ? `${Date.now()}-${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}` : undefined,
        use_filename: true,
        unique_filename: true,
      },
      (error, result) => {
        if (error) return reject(error);
        return resolve(result);
      }
    );
    stream.end(buffer);
  });
}

export function getSignedCloudinaryAssetUrl(publicId, { resourceType = 'image', ttlSeconds = 300 } = {}) {
  if (!isConfigured || !publicId) return '';
  return cloudinary.url(publicId, {
    type: 'authenticated',
    resource_type: resourceType,
    sign_url: true,
    secure: true,
    expires_at: Math.floor(Date.now() / 1000) + ttlSeconds,
  });
}

export default cloudinary;
