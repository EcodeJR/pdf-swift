require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');

(async () => {
  const index = process.argv.indexOf('--email');
  const email = process.argv[index + 1]?.trim().toLowerCase();
  if (index < 0 || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Usage: npm run admin:bootstrap -- --email you@example.com');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required. Run from the server folder.');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  if (await User.exists({ role: 'owner' })) throw new Error('An owner already exists. Ask the owner to assign staff roles from the admin panel.');
  const user = await User.findOne({ email });
  if (!user) throw new Error('Register this email in the main app first. No account was created or changed.');
  if (user.isSuspended) throw new Error('Restore the account before making it the owner.');
  user.role = 'owner'; user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  console.log('Owner role assigned to the existing account. Sign in through the admin frontend with its existing password.');
})().catch(error => { console.error(error.message.includes('mongodb') ? 'Could not connect to the database.' : error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
