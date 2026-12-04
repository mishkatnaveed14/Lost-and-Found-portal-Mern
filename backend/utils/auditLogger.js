import AuditLog from '../model/AuditLog.js';

export async function recordAuditLog({
  req,
  actor = null,
  action,
  targetType,
  targetId = '',
  targetLabel = '',
  details = '',
}) {
  try {
    const actingUser = actor || req?.user;
    if (!actingUser?._id) return null;

    const ipAddress =
      (typeof req?.headers?.['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : '') ||
      req?.ip ||
      '';

    return await AuditLog.create({
      actor: actingUser._id,
      actorName: actingUser.name || 'Administrator',
      actorEmail: actingUser.email || '',
      actorRole: actingUser.role || 'admin',
      action,
      targetType,
      targetId: targetId ? String(targetId) : '',
      targetLabel: String(targetLabel || '').slice(0, 200),
      details: String(details || '').slice(0, 600),
      ipAddress: String(ipAddress).slice(0, 80),
    });
  } catch (err) {
    console.warn('Audit log write failed:', err?.message || err);
    return null;
  }
}
