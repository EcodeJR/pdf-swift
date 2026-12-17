const allowedOrigins = () => [process.env.CLIENT_URL || 'http://localhost:3000', process.env.ADMIN_URL || 'http://localhost:3001'].map(value => value.replace(/\/$/, ''));
module.exports = {
  origin(origin, callback) { callback(null, !origin || allowedOrigins().includes(origin)); },
  credentials: true,
};
