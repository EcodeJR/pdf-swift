const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const issueDownloadToken = (resource, expiresAt) => jwt.sign(
  { resource, purpose: 'download' }, process.env.JWT_SECRET,
  { expiresIn: Math.max(1, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)) }
);
const canAccess = (req, record, resource) => {
  if (!record || (record.expiresAt && new Date(record.expiresAt) <= new Date())) return false;
  if (record.userId) return Boolean(req.user && String(record.userId) === String(req.user._id));
  try {
    const claim = jwt.verify(String(req.query?.token || req.headers?.['x-download-token'] || ''), process.env.JWT_SECRET);
    return claim.purpose === 'download' && claim.resource === resource;
  } catch { return false; }
};
const tokenHash = token => crypto.createHash('sha256').update(String(token)).digest('hex');
const jobAccess = (req, data) => data.userId
  ? Boolean(req.user && String(data.userId) === String(req.user._id))
  : Boolean(data.accessTokenHash && tokenHash(req.headers?.['x-job-token'] || req.query?.token || '') === data.accessTokenHash);
module.exports = { issueDownloadToken, canAccess, tokenHash, jobAccess };
