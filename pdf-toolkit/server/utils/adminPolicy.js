const permissions = {
  support: ['overview:read', 'users:read', 'contacts:read', 'contacts:write'],
  admin: ['overview:read', 'users:read', 'users:write', 'conversions:read', 'conversions:delete', 'payments:read', 'contacts:read', 'contacts:write', 'jobs:read', 'jobs:write', 'settings:read', 'settings:write', 'audit:read'],
};
permissions.owner = [...permissions.admin, 'roles:write'];
const allowed = (role, permission) => Boolean(permissions[role]?.includes(permission));
const publicAdmin = user => ({ id: String(user._id), name: user.name, email: user.email, role: user.role, permissions: permissions[user.role] || [] });
const hashToken = token => require('crypto').createHash('sha256').update(token).digest('hex');
const escapeSearch = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pagination = query => ({ page: Math.min(100000, Math.max(1, parseInt(query.page, 10) || 1)), limit: Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20)) });
const httpError = (status, message) => Object.assign(new Error(message), { status });
module.exports = { permissions, allowed, publicAdmin, hashToken, escapeSearch, pagination, httpError };
