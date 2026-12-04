import User from '../model/User.js';

export async function seedAdminFromEnv() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD?.trim();
  const name = process.env.ADMIN_NAME?.trim() || 'Campus Administrator';

  if (!email || !password) {
    return null;
  }

  if (password.length < 6) {
    console.warn('[Admin Seed] ADMIN_PASSWORD must be at least 6 characters. Skipping.');
    return null;
  }

  const existing = await User.findOne({ email });
  if (existing) {
    let changed = false;
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      changed = true;
    }
    if (!existing.isVerified) {
      existing.isVerified = true;
      changed = true;
    }
    if (existing.isActive === false) {
      existing.isActive = true;
      changed = true;
    }
    if (changed) {
      await existing.save();
      console.log(`[Admin Seed] Elevated existing user ${email} to verified admin.`);
    }
    return existing;
  }

  const admin = await User.create({
    name,
    email,
    password,
    role: 'admin',
    isVerified: true,
    isActive: true,
    department: 'Campus Administration',
  });

  console.log(`[Admin Seed] Confidential admin account initialized for ${email}.`);
  return admin;
}
