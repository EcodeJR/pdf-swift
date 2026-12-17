const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const rateLimit = require('express-rate-limit');
const authLimiter = rateLimit({windowMs: 15*60*1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false});
router.use((req,res,next) => {
  for (const key of ['email','password','newPassword','token','name']) if (req.body[key] != null && (typeof req.body[key] !== 'string' || req.body[key].length > (key === 'password' || key === 'newPassword' ? 256 : 512))) return res.status(400).json({message:'Invalid account details'});
  if (typeof req.body.email === 'string') {req.body.email = req.body.email.trim().toLowerCase(); if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email)||req.body.email.length>254)return res.status(400).json({message:'Please provide a valid email address'});}
  next();
});
for (const route of ['/register','/login','/forgot-password','/reset-password']) router.use(route, authLimiter);
const {
  sendWelcomeEmail,
  sendSecurityAlert,
  sendPasswordReset,
  sendPasswordChanged
} = require('../utils/email');

// Generate JWT Token
const generateToken = (user) => {
  return jwt.sign({ userId: user._id, tokenVersion: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
    expiresIn: '30d'
  });
};

// @route   POST /api/auth/register
// @desc    Register new user
// @access  Public
router.post('/register', async (req, res) => {
  try {
    if (!(await require('../utils/operations').getOperations()).registrationEnabled) return res.status(503).json({ message: 'New registrations are temporarily paused. Please try again later.' });
    const { email, password, name } = req.body;

    // Validation
    if (!email || !password) {
      return res.status(400).json({ message: 'Please provide email and password' });
    }

    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long' });
    }

    // Check if user exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'Email already registered' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user
    const user = await User.create({
      name: name || null,
      email,
      password: hashedPassword
    });

    // Generate token
    const token = generateToken(user);

    // Send welcome email
    sendWelcomeEmail(email).catch(() => console.warn('Welcome email failed'));

    res.status(201).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        isPremium: user.isPremium,
        conversionsThisHour: user.conversionsThisHour,
        preferences: user.preferences,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ message: 'Server error during registration' });
  }
});

// @route   POST /api/auth/login
// @desc    Login user
// @access  Public
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validation
    if (!email || !password) {
      return res.status(400).json({ message: 'Please provide email and password' });
    }

    // Find user
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Check password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch || user.isSuspended) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Get IP and device info
    const ip = req.ip || req.connection.remoteAddress;
    const device = req.headers['user-agent'] || 'Unknown device';

    // Check for new device/IP
    const isNewDevice = user.lastLoginIP && user.lastLoginIP !== ip;
    if (isNewDevice) {
      sendSecurityAlert(email, ip, device).catch(() => console.warn('Security email failed'));
    }

    // Update last login info
    user.lastLoginDate = new Date();
    user.lastLoginIP = ip;
    user.lastLoginDevice = device;
    await user.save();

    // Generate token
    const token = generateToken(user);

    res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        isPremium: user.isPremium,
        conversionsThisHour: user.conversionsThisHour,
        preferences: user.preferences,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login' });
  }
});

// @route   GET /api/auth/me
// @desc    Get current user
// @access  Private
router.get('/me', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    res.json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        isPremium: user.isPremium,
        subscriptionStatus: user.subscriptionStatus,
        conversionsThisHour: user.conversionsThisHour,
        filesStored: user.filesStored.length,
        accountCreatedAt: user.accountCreatedAt,
        preferences: user.preferences,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST /api/auth/forgot-password
// @desc    Request password reset
// @access  Public
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
      return res.json({ message: 'If an account exists, a reset email will be sent.' });
    }

    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.passwordResetToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.passwordResetExpires = Date.now() + 3600000; // 1 hour
    await user.save();

    // Send reset email
    await sendPasswordReset(email, resetToken).catch(()=>console.warn('Password reset delivery failed'));

    res.json({ message: 'If an account exists, a reset email will be sent.' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST /api/auth/reset-password
// @desc    Reset password with token
// @access  Public
router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long' });
    }

    const user = await User.findOne({
      passwordResetToken: crypto.createHash('sha256').update(String(token || '')).digest('hex'),
      passwordResetExpires: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({ message: 'Invalid or expired reset token' });
    }

    // Hash new password
    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    await user.save();

    // Send confirmation email
    sendPasswordChanged(user.email).catch(() => console.warn('Password notification failed'));

    res.json({ message: 'Password reset successful' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/auth/stats
// @desc    Get user statistics for dashboard
// @access  Private
router.get('/stats', protect, require('../controllers/statsController'));
module.exports = router;
