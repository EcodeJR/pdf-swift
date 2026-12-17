const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      // Get token from header
      token = req.headers.authorization.split(' ')[1];

      // Verify token
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded.aud) return res.status(401).json({ message: 'Use your regular account session for this request.' });

      // Get user from token
      req.user = await User.findById(decoded.userId).select('-password');

      if (!req.user) {
        return res.status(401).json({ message: 'User not found' });
      }
      if (req.user.isSuspended) return res.status(403).json({ message: 'Your account is suspended. Please contact support.' });

      if ((decoded.tokenVersion || 0) !== (req.user.tokenVersion || 0)) return res.status(401).json({message:'Please sign in again'});
      if (req.user.isPremium && req.user.premiumExpiresAt && req.user.premiumExpiresAt <= new Date()) {
        req.user.isPremium = false; req.user.subscriptionStatus = 'expired'; await req.user.save();
      }
      next();
    } catch (error) {
      console.error(error);
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }
};

// Optional auth - attach user if token exists, but don't block request
const optionalAuth = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded.aud) return res.status(401).json({ message: 'Use your regular account session for this request.' });
      req.user = await User.findById(decoded.userId).select('-password');
      if (!req.user || (decoded.tokenVersion || 0) !== (req.user.tokenVersion || 0)) return res.status(401).json({message:'Please sign in again'});
      if (req.user.isSuspended) return res.status(403).json({ message: 'Your account is suspended. Please contact support.' });
      if (req.user.isPremium && req.user.premiumExpiresAt && req.user.premiumExpiresAt <= new Date()) { req.user.isPremium = false; req.user.subscriptionStatus = 'expired'; await req.user.save(); }
    } catch (error) {
      return res.status(401).json({message:'Please sign in again'});
    }
  }

  next();
};

// Admin middleware - check if user is admin
const admin = (req, res, next) => {
  if (req.user && !req.user.isSuspended && ['admin', 'owner'].includes(req.user.role)) {
    next();
  } else {
    return res.status(403).json({ message: 'Access denied. Admin only.' });
  }
};

module.exports = { protect, optionalAuth, admin };
