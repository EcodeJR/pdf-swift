const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Session = require('../models/AdminSession');
const { allowed, hashToken, httpError } = require('../utils/adminPolicy');

const protectAdmin = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.match(/^Bearer ([^ ]+)$/)?.[1];
    if (!token) return res.status(401).json({ message: 'Sign in to the admin workspace.' });
    const claim = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'], audience: 'pdfswift-admin', issuer: 'pdfswift' });
    const session = await Session.findOne({ tokenHash: hashToken(token), userId: claim.userId, expiresAt: { $gt: new Date() } });
    const user = session && await User.findById(claim.userId).select('name email role isSuspended tokenVersion password');
    if (!user || user.isSuspended || !['support', 'admin', 'owner'].includes(user.role) || (claim.tokenVersion || 0) !== (user.tokenVersion || 0)) return res.status(401).json({ message: 'Your admin session has ended. Please sign in again.' });
    req.adminUser = user;
    req.adminSession = session;
    res.set('Cache-Control', 'no-store');
    next();
  } catch { res.status(401).json({ message: 'Your admin session has ended. Please sign in again.' }); }
};
const permit = permission => (req, res, next) => allowed(req.adminUser?.role, permission) ? next() : res.status(403).json({ message: 'Your role cannot perform this action.' });
const confirmMutation = async (req, res, next) => {
  try {
    if (typeof req.body.reason !== 'string' || req.body.reason.trim().length < 5 || req.body.reason.length > 500) throw httpError(400, 'Provide a reason between 5 and 500 characters.');
    if (typeof req.body.confirmPassword !== 'string' || req.body.confirmPassword.length > 256 || !await bcrypt.compare(req.body.confirmPassword, req.adminUser.password)) throw httpError(403, 'Confirm your current password to make this change.');
    next();
  } catch (error) { res.status(error.status || 503).json({ message: error.status ? error.message : 'Could not confirm this action.' }); }
};
module.exports = { protectAdmin, permit, confirmMutation };
