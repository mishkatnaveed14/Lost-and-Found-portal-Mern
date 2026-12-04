import User from '../model/User.js';
import { verifyToken } from '../utils/tokenHelper.js';

export async function protect(req, res, next) {
  try {
    let token = '';
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.cookies?.cg_token) {
      token = req.cookies.cg_token;
    }

    if (!token) {
      return res.status(401).json({ message: 'Authentication required. Please sign in.' });
    }

    const decoded = verifyToken(token);
    if (decoded.purpose === 'admin_2fa') {
      return res.status(401).json({ message: 'Two-factor verification must be completed before accessing this route.' });
    }
    if (decoded.purpose && decoded.purpose !== 'access') {
      return res.status(401).json({ message: 'Invalid session token type.' });
    }
    const user = await User.findById(decoded.id);
    if (!user || user.isActive === false) {
      return res.status(401).json({ message: 'Session user no longer exists or has been removed.' });
    }
    if (user.isSuspended) {
      return res.status(401).json({ message: 'Your account has been suspended by an administrator.' });
    }
    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
      return res.status(401).json({ message: 'Session invalidated. Please sign in again.' });
    }
    if (user.isVerified === false) {
      return res.status(403).json({ message: 'Email verification is required before accessing CampusGrid.' });
    }

    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired session token.' });
  }
}
