const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Conversion = require('../models/Conversion');
const Contact = require('../models/Contact');
const PaymentEvent = require('../models/PaymentEvent');
const Session = require('../models/AdminSession');
const Audit = require('../models/AdminAudit');
const Operations = require('../models/Operations');
const { publicAdmin, hashToken, pagination, escapeSearch, httpError } = require('../utils/adminPolicy');
const { toolKeys, getOperations, clearOperationsCache } = require('../utils/operations');

const userFields = 'name email role isSuspended suspensionReason isPremium premiumExpiresAt subscriptionStatus paymentProvider totalConversions conversionsThisMonth conversionsThisHour createdAt lastLoginDate emailVerified';
const recordFields = 'userId conversionType originalFileName outputFileName fileSize conversionTime storageType createdAt expiresAt';
const validId = id => { if (!mongoose.isObjectIdOrHexString(id)) throw httpError(400, 'Invalid record ID.'); return id; };
const literalSearch = value => {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > 100) throw httpError(400, 'Search must be at most 100 characters.');
  return new RegExp(escapeSearch(value.trim()), 'i');
};
const wrap = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (error) { if (!error.status) console.error('Admin request failed:', error.name); res.status(error.status || 503).json({ message: error.status ? error.message : 'The admin service could not complete this request. Please retry.' }); }
};
const auditChange = async (req, action, targetId, before, after, change) => {
  // Persist intent before modifying data. A pending entry is visible if the process stops mid-action.
  const entry = await Audit.create({ actorId: req.adminUser._id, actorEmail: req.adminUser.email, action, targetId: String(targetId), reason: req.body.reason.trim(), before, after });
  let applied = false;
  try { const result = await change(); applied = true; entry.outcome = 'completed'; await entry.save(); return result; }
  catch (error) { if (!applied) { entry.outcome = 'failed'; await entry.save().catch(() => {}); } throw error; }
};
const list = async (Model, filter, query, select, populate) => {
  const { page, limit } = pagination(query);
  let cursor = Model.find(filter).select(select).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit);
  if (populate) cursor = cursor.populate(populate, 'name email');
  const [items, total] = await Promise.all([cursor.lean(), Model.countDocuments(filter)]);
  return { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
};

exports.login = wrap(async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== 'string' || email.length > 254 || typeof password !== 'string' || password.length > 256) throw httpError(400, 'Provide your email and password.');
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  // Always perform a password comparison, including for unknown accounts.
  const fallback = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
  const matches = await bcrypt.compare(password, user?.password || fallback);
  if (!matches || !user || user.isSuspended || !['support', 'admin', 'owner'].includes(user.role)) throw httpError(401, 'Unable to sign in with these admin credentials.');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
  const token = jwt.sign({ userId: user._id, tokenVersion: user.tokenVersion || 0 }, process.env.JWT_SECRET, { algorithm: 'HS256', audience: 'pdfswift-admin', issuer: 'pdfswift', expiresIn: '30m', jwtid: crypto.randomUUID() });
  await Session.create({ userId: user._id, tokenHash: hashToken(token), expiresAt });
  res.set('Cache-Control', 'no-store').json({ token, expiresAt, user: publicAdmin(user) });
});
exports.me = wrap(async (req, res) => res.json({ user: publicAdmin(req.adminUser), expiresAt: req.adminSession.expiresAt }));
exports.logout = wrap(async (req, res) => { await Session.deleteOne({ _id: req.adminSession._id }); res.json({ message: 'Signed out.' }); });

exports.overview = wrap(async (req, res) => {
  const since = new Date(Date.now() - 30 * 86400000);
  const [users, suspended, premium, conversions, contacts, storage, usage, activity, revenue] = await Promise.all([
    User.countDocuments({}), User.countDocuments({ isSuspended: true }), User.countDocuments({ isPremium: true, $or: [{ premiumExpiresAt: null }, { premiumExpiresAt: { $gt: new Date() } }] }),
    Conversion.countDocuments({ createdAt: { $gte: since } }), Contact.countDocuments({ status: 'new' }),
    Conversion.aggregate([{ $match: { $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] } }, { $group: { _id: '$storageType', bytes: { $sum: '$fileSize' }, count: { $sum: 1 } } }]),
    Conversion.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$conversionType', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Conversion.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    // Keep currencies separate; never add unlike amounts.
    ['admin', 'owner'].includes(req.adminUser.role) ? PaymentEvent.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$currency', amount: { $sum: '$amount' }, count: { $sum: 1 } } }]) : [],
  ]);
  res.json({ users, suspended, premium, conversions, newContacts: contacts, storage, usage, activity, revenue, since, note: 'Conversion history is retained with files and decreases as files expire. These are retained records, not lifetime billing analytics.' });
});
exports.users = wrap(async (req, res) => {
  const filter = {}, search = literalSearch(req.query.search);
  if (search) filter.$or = [{ email: search }, { name: search }];
  if (req.query.status === 'suspended') filter.isSuspended = true;
  if (req.query.status === 'active') filter.isSuspended = { $ne: true };
  if (req.query.role) { if (!['user', 'support', 'admin', 'owner'].includes(req.query.role)) throw httpError(400, 'Invalid role.'); filter.role = req.query.role; }
  res.json(await list(User, filter, req.query, userFields));
});
exports.userDetail = wrap(async (req, res) => {
  const user = await User.findById(validId(req.params.id)).select(userFields).lean();
  if (!user) throw httpError(404, 'User not found.');
  const conversions = await Conversion.countDocuments({ userId: user._id });
  res.json({ user, retainedConversions: conversions });
});
exports.changeUser = wrap(async (req, res) => {
  const user = await User.findById(validId(req.params.id));
  if (!user) throw httpError(404, 'User not found.');
  if (String(user._id) === String(req.adminUser._id)) throw httpError(409, 'Use your account settings for your own account.');
  if (user.role === 'owner') throw httpError(403, 'Owner accounts cannot be changed from this panel.');
  if (user.role && user.role !== 'user' && req.adminUser.role !== 'owner') throw httpError(403, 'Only the owner can change staff accounts.');
  const action = req.body.action;
  let changes, revoke = false;
  switch (action) {
    case 'suspend': changes = { isSuspended: true, suspensionReason: req.body.reason.trim() }; revoke = true; break;
    case 'restore': changes = { isSuspended: false, suspensionReason: null }; break;
    case 'revoke-sessions': changes = {}; revoke = true; break;
    case 'grant-premium': {
      const end = new Date(req.body.premiumExpiresAt);
      if (!Number.isFinite(+end) || +end <= Date.now() || +end > Date.now() + 366 * 86400000) throw httpError(400, 'Choose a premium end date within the next year.');
      if (user.premiumExpiresAt && +user.premiumExpiresAt > +end) throw httpError(409, 'A grant cannot shorten existing paid access.');
      changes = { isPremium: true, premiumExpiresAt: end, subscriptionStatus: user.subscriptionStatus === 'cancelled' ? 'cancelled' : 'active' }; break;
    }
    case 'revoke-premium':
      if (user.subscriptionId) throw httpError(409, 'Cancel the recurring subscription with the payment provider before revoking access.');
      changes = { isPremium: false, premiumExpiresAt: new Date(), subscriptionStatus: 'expired' }; break;
    case 'role':
      if (req.adminUser.role !== 'owner') throw httpError(403, 'Only the owner can assign staff roles.');
      if (!['user', 'support', 'admin'].includes(req.body.role)) throw httpError(400, 'Choose user, support, or admin.');
      changes = { role: req.body.role }; revoke = true; break;
    default: throw httpError(400, 'Unsupported user action.');
  }
  const before = Object.fromEntries(Object.keys(changes).map(key => [key, user[key]]));
  await auditChange(req, 'user.' + action, user._id, before, changes, async () => {
    const filter = { _id: user._id, ...(user.role && user.role !== 'user' ? { role: user.role } : { $or: [{ role: 'user' }, { role: { $exists: false } }] }) };
    await User.updateOne(filter, { $set: changes, ...(revoke ? { $inc: { tokenVersion: 1 } } : {}) }).then(result => { if (!result.matchedCount) throw httpError(409, 'This user changed. Reload and try again.'); });
    if (revoke) {
      await Session.deleteMany({ userId: user._id });
      req.app.get('io')?.in('user:' + user._id).disconnectSockets(true);
    }
  });
  res.json({ message: 'User updated.' });
});

exports.conversions = wrap(async (req, res) => {
  const filter = {}, search = literalSearch(req.query.search);
  if (search) filter.$or = [{ originalFileName: search }, { outputFileName: search }];
  if (req.query.userId) filter.userId = validId(req.query.userId);
  if (req.query.tool) { if (!toolKeys.includes(req.query.tool)) throw httpError(400, 'Invalid tool.'); filter.conversionType = req.query.tool; }
  if (req.query.storage) { if (!['cloud', 'temporary'].includes(req.query.storage)) throw httpError(400, 'Invalid storage type.'); filter.storageType = req.query.storage; }
  res.json(await list(Conversion, filter, req.query, recordFields, 'userId'));
});
exports.deleteConversion = wrap(async (req, res) => {
  const record = await Conversion.findById(validId(req.params.id));
  if (!record) throw httpError(404, 'File record not found.');
  await auditChange(req, 'conversion.delete', record._id, { fileName: record.outputFileName, userId: record.userId, storageType: record.storageType }, null, async () => {
    await require('../utils/storageService').removeBytes(record);
    await Conversion.deleteOne({ _id: record._id });
  });
  res.json({ message: 'File bytes and conversion record deleted.' });
});
exports.payments = wrap(async (req, res) => {
  const filter = {}, search = literalSearch(req.query.search);
  if (search) filter.$or = [{ transactionId: search }, { txRef: search }];
  if (req.query.userId) filter.userId = validId(req.query.userId);
  res.json(await list(PaymentEvent, filter, req.query, 'transactionId userId txRef amount currency periodEnd createdAt', 'userId'));
});
exports.contacts = wrap(async (req, res) => {
  const filter = {}, search = literalSearch(req.query.search);
  if (search) filter.$or = [{ subject: search }, { email: search }, { name: search }];
  if (req.query.status) { if (!['new', 'read', 'replied'].includes(req.query.status)) throw httpError(400, 'Invalid contact status.'); filter.status = req.query.status; }
  res.json(await list(Contact, filter, req.query, 'name email subject message status adminNotes createdAt updatedAt'));
});
exports.changeContact = wrap(async (req, res) => {
  const contact = await Contact.findById(validId(req.params.id));
  if (!contact) throw httpError(404, 'Message not found.');
  if (!['new', 'read', 'replied'].includes(req.body.status) || typeof req.body.adminNotes !== 'string' || req.body.adminNotes.length > 2000) throw httpError(400, 'Choose a valid status and notes under 2,000 characters.');
  const changes = { status: req.body.status, adminNotes: req.body.adminNotes };
  await auditChange(req, 'contact.update', contact._id, { status: contact.status }, { status: changes.status, notesUpdated: changes.adminNotes !== (contact.adminNotes || '') }, () => Contact.updateOne({ _id: contact._id }, { $set: changes }));
  res.json({ message: 'Support message updated. No email was sent.' });
});
exports.audit = wrap(async (req, res) => res.json(await list(Audit, {}, req.query, 'actorId actorEmail action targetId reason before after outcome createdAt updatedAt')));
exports.settings = wrap(async (req, res) => res.json({ settings: await getOperations(), tools: toolKeys, capabilities: require('../config/capabilities') }));
exports.changeSettings = wrap(async (req, res) => {
  const value = req.body.settings;
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Number.isInteger(value.revision) || typeof value.maintenance !== 'boolean' || typeof value.registrationEnabled !== 'boolean' || typeof value.announcement !== 'string' || value.announcement.length > 300 || typeof value.maintenanceMessage !== 'string' || !value.maintenanceMessage.trim() || value.maintenanceMessage.length > 300 || !Array.isArray(value.disabledTools) || value.disabledTools.some(tool => !toolKeys.includes(tool))) throw httpError(400, 'Invalid settings. Reload the settings and try again.');
  await Operations.updateOne({ _id: 'site' }, { $setOnInsert: { revision: 0 } }, { upsert: true });
  const before = await Operations.findById('site').lean();
  const changes = { maintenance: value.maintenance, registrationEnabled: value.registrationEnabled, announcement: value.announcement.trim(), maintenanceMessage: value.maintenanceMessage.trim(), disabledTools: [...new Set(value.disabledTools)] };
  await auditChange(req, 'settings.update', 'site', before, changes, async () => {
    const updated = await Operations.findOneAndUpdate({ _id: 'site', revision: value.revision }, { $set: changes, $inc: { revision: 1 } }, { new: true });
    if (!updated) throw httpError(409, 'Another administrator changed these settings. Reload before saving.');
    clearOperationsCache();
  });
  res.json({ message: 'Settings saved. Other server instances refresh within five seconds.', settings: await getOperations() });
});

const queueFor = name => {
  if (!['conversion', 'ocr'].includes(name)) throw httpError(400, 'Invalid queue.');
  const queues = require('../utils/jobQueue');
  return name === 'ocr' ? queues.ocrQueue : queues.conversionQueue;
};
exports.jobs = wrap(async (req, res) => {
  const name = req.query.queue || 'conversion', queue = queueFor(name);
  if (queue.client.status !== 'ready') return res.json({ available: false, items: [], message: 'Redis queue is disabled or unavailable. Direct tools can still operate.' });
  const state = req.query.state || 'failed';
  if (!['waiting', 'active', 'completed', 'failed', 'delayed', 'paused'].includes(state)) throw httpError(400, 'Invalid queue state.');
  const { page, limit } = pagination(req.query);
  const [counts, jobs] = await Promise.all([queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused'), queue.getJobs([state], (page - 1) * limit, page * limit - 1)]);
  res.json({ available: true, counts, items: await Promise.all(jobs.map(async job => ({ id: String(job.id), queue: name, state: await job.getState(), progress: job.progress(), tool: job.data.conversionType || job.data.ocrType, userId: job.data.userId, fileName: job.data.fileName, createdAt: new Date(job.timestamp), attempts: job.attemptsMade }))), pagination: { page, limit, total: counts[state] || 0, pages: Math.ceil((counts[state] || 0) / limit) } });
});
exports.cancelJob = wrap(async (req, res) => {
  if (!/^[\w-]{1,100}$/.test(req.params.id)) throw httpError(400, 'Invalid job ID.');
  const queue = queueFor(req.params.queue);
  if (queue.client.status !== 'ready') throw httpError(503, 'Queue is unavailable.');
  const job = await queue.getJob(req.params.id);
  if (!job) throw httpError(404, 'Job not found.');
  if (!['waiting', 'delayed', 'paused'].includes(await job.getState())) throw httpError(409, 'Only pending jobs can be cancelled.');
  const path = require('path'), fs = require('fs').promises;
  const root = path.resolve(__dirname, '../uploads/queued');
  const input = typeof job.data.filePath === 'string' ? path.resolve(job.data.filePath) : '';
  if (!input || path.dirname(input) !== root) throw httpError(409, 'This job does not have a valid queued upload.');
  await auditChange(req, 'job.cancel', job.id, { queue: req.params.queue, tool: job.data.conversionType || job.data.ocrType }, null, async () => {
    await job.remove();
    await fs.unlink(input).catch(error => { if (error.code !== 'ENOENT') throw error; });
  });
  res.json({ message: 'Job cancelled and queued upload removed.' });
});
exports.system = wrap(async (req, res) => {
  const redis = require('../config/redis');
  res.json({ database: mongoose.connection.readyState === 1 ? 'ready' : 'unavailable', redis: redis.status, queueEnabled: process.env.REDIS_ENABLED !== 'false', uptimeSeconds: Math.round(process.uptime()), nodeVersion: process.version,
    integrations: { payments: Boolean(process.env.FLW_SECRET_KEY), email: Boolean(process.env.SENDGRID_API_KEY || (process.env.EMAIL_USER && process.env.EMAIL_PASS)), libreOfficePathConfigured: Boolean(process.env.LIBREOFFICE_PATH) },
    note: 'Integration configuration indicators do not verify service health. Server secrets are never returned.' });
});
