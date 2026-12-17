const express = require('express');
const router = express.Router();
const axios = require('axios');
const { protect } = require('../middleware/auth');
const User = require('../models/User');
const Conversion = require('../models/Conversion');
const { removeBytes, downloadUrl } = require('../utils/storageService');
router.use((req,res,next)=>{
  for(const key of ['name','password','currentPassword','newPassword']) if(req.body[key] != null && (typeof req.body[key]!=='string'||req.body[key].length>256))return res.status(400).json({message:'Invalid account details'});
  for(const key of ['emailNotifications','marketingEmails','darkMode'])if(req.body[key] != null && typeof req.body[key]!=='boolean')return res.status(400).json({message:'Invalid preference'});
  next();
});

// @route   GET /api/user/stats
// @desc    Get user statistics
// @access  Private
router.get('/stats', protect, require('../controllers/statsController'));
// @route   GET /api/user/conversion-history
// @desc    Get user's conversion history
// @access  Private
router.get('/conversion-history', protect, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const conversions = await Conversion.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip);

    const total = await Conversion.countDocuments({ userId: req.user._id });

    res.json({
      conversions,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalConversions: total
    });
  } catch (error) {
    console.error('Get conversion history error:', error.message);
    res.status(500).json({ message: 'Error fetching conversion history' });
  }
});

// @route   GET /api/user/files
// @desc    Get user's files (both temporary and cloud storage)
// @access  Private
router.get('/files', protect, async (req, res) => {
  try {
    // Get all user files, sorted by most recent
    const allFiles = await Conversion.find({
      userId: req.user._id
    }).sort({ createdAt: -1 });

    // Add expiry information for each file
    const now = Date.now();
    const filesWithExpiry = allFiles.map(file => {
      const fileObj = file.toObject();
      const artifact = fileObj.artifacts?.[0] || { filename: fileObj.outputFileName, gridFsFileId: fileObj.gridFsFileId };
      fileObj.downloadUrl = downloadUrl(fileObj, artifact);
      fileObj.artifacts = (fileObj.artifacts || []).map(item => ({ ...item, downloadUrl: downloadUrl(fileObj, item) }));

      if (fileObj.expiresAt) {
        const expiresAtTime = new Date(fileObj.expiresAt).getTime();
        const timeRemaining = expiresAtTime - now;

        return {
          ...fileObj,
          timeRemaining: Math.max(0, timeRemaining), // milliseconds
          isExpired: timeRemaining <= 0,
          expiresIn: timeRemaining > 0 ? Math.ceil(timeRemaining / 60000) : 0 // minutes
        };
      }

      // Cloud files don't expire
      return {
        ...fileObj,
        timeRemaining: null,
        isExpired: false,
        expiresIn: null
      };
    });

    // Filter out expired files
    const activeFiles = filesWithExpiry.filter(f => !f.isExpired);

    res.json({ files: activeFiles });
  } catch (error) {
    console.error('Get files error:', error.message);
    res.status(500).json({ message: 'Error fetching files' });
  }
});

// @route   DELETE /api/user/files/:id
// @desc    Delete a file
// @access  Private
router.delete('/files/:id', protect, async (req, res) => {
  try {
    const conversion = await Conversion.findOne({
      _id: req.params.id,
      userId: req.user._id
    });

    if (!conversion) {
      return res.status(404).json({ message: 'File not found' });
    }

    await removeBytes(conversion);
    await Conversion.findByIdAndDelete(req.params.id);

    res.json({ message: 'File deleted successfully' });
  } catch (error) {
    console.error('Delete file error:', error.message);
    res.status(500).json({ message: 'Error deleting file' });
  }
});

// @route   PUT /api/user/profile
// @desc    Update user profile (name, etc.)
// @access  Private
router.put('/profile', protect, async (req, res) => {
  try {
    const { name } = req.body;

    if (typeof name !== 'string' || !name.trim() || name.length > 100) {
      return res.status(400).json({ message: 'Name cannot be empty' });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { name: name.trim() },
      { new: true }
    ).select('-password');

    res.json({
      message: 'Profile updated successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        isPremium: user.isPremium
      }
    });
  } catch (error) {
    console.error('Update profile error:', error.message);
    res.status(500).json({ message: 'Error updating profile' });
  }
});

// @route   PUT /api/user/password
// @desc    Change password
// @access  Private
router.put('/password', protect, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const bcrypt = require('bcryptjs');
    const { sendPasswordChanged } = require('../utils/email');

    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) {
      return res.status(400).json({ message: 'New password must be at least 8 characters long' });
    }

    const user = await User.findById(req.user._id);

    // Check current password
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Incorrect current password' });
    }

    // Hash new password
    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    // Send confirmation email
    sendPasswordChanged(user.email).catch(() => console.warn('Password notification failed'));

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    console.error('Change password error:', error.message);
    res.status(500).json({ message: 'Error changing password' });
  }
});

// @route   PUT /api/user/preferences
// @desc    Update user preferences
// @access  Private
router.put('/preferences', protect, async (req, res) => {
  try {
    const { emailNotifications, marketingEmails, darkMode } = req.body;
    if ([emailNotifications,marketingEmails,darkMode].some(value=>value!==undefined && typeof value!=='boolean')) return res.status(400).json({message:'Preferences must be true or false'});

    const user = await User.findById(req.user._id);

    if (emailNotifications !== undefined) user.preferences.emailNotifications = emailNotifications;
    if (marketingEmails !== undefined) user.preferences.marketingEmails = marketingEmails;
    if (darkMode !== undefined) user.preferences.darkMode = darkMode;

    await user.save();

    res.json({
      message: 'Preferences updated',
      preferences: user.preferences
    });
  } catch (error) {
    console.error('Update preferences error:', error.message);
    res.status(500).json({ message: 'Error updating preferences' });
  }
});

// @route   DELETE /api/user/account
// @desc    Delete user account
// @access  Private
router.delete('/account', protect, async (req, res) => {
  try {
    const { password } = req.body;
    if (typeof password !== 'string') return res.status(400).json({message:'Password is required'});
    const bcrypt = require('bcryptjs');

    const user = await User.findById(req.user._id);

    const FLW_BASE_URL = process.env.FLW_BASE_URL || 'https://api.flutterwave.com/v3';
    if (user.role === 'owner') return res.status(409).json({ message: 'Transfer ownership through the server before deleting the owner account.' });
    const flutterwaveHeaders = {
      Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`,
      'Content-Type': 'application/json'
    };

    // Verify password before deletion
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Incorrect password' });
    }

    // Best-effort subscription cancellation before deleting account data.
    if (user.subscriptionId && user.paymentProvider === 'flutterwave') {
      if(!process.env.FLW_SECRET_KEY)return res.status(503).json({message:'Subscription cancellation is unavailable. Your account has not been deleted.'});
      let cancelled=false;
      const cancelAttempts = [
        () => axios.put(
          `${FLW_BASE_URL}/subscriptions/${user.subscriptionId}/cancel`,
          {},
          { headers: flutterwaveHeaders, timeout: 15000 }
        ),
        () => axios.post(
          `${FLW_BASE_URL}/subscriptions/${user.subscriptionId}/cancel`,
          {},
          { headers: flutterwaveHeaders, timeout: 15000 }
        )
      ];

      for (const attempt of cancelAttempts) {
        try {
          const response = await attempt();
          if (response.data?.status === 'success') {
            cancelled=true;
            break;
          }
        } catch (cancelError) {
          console.warn('Failed to cancel Flutterwave subscription during account deletion:', cancelError.message);
        }
      }
      if(!cancelled)return res.status(503).json({message:'Could not cancel your subscription. Your account has not been deleted.'});
    }

    // Delete all user files
    for (const record of await Conversion.find({ userId: user._id })) await removeBytes(record);
    await Conversion.deleteMany({ userId: user._id });

    // Delete user
    await User.findByIdAndDelete(user._id);

    res.json({ message: 'Account deleted successfully' });
  } catch (error) {
    console.error('Delete account error:', error.message);
    res.status(500).json({ message: 'Error deleting account' });
  }
});

module.exports = router;
