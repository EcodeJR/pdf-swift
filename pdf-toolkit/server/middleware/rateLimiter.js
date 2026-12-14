const rateLimit = require('express-rate-limit');
const redis = require('../config/redis');
const User = require('../models/User');
const capabilities = require('../config/capabilities');
const fallback = new Map();
const getRateLimitKey = req => req.user ? 'ratelimit:user:' + req.user._id : 'ratelimit:guest:' + req.ip;
const checkRateLimit = async (key, limit, windowMs) => {
  if (redis.status === 'ready') {
    try {
      const [count, ttl] = await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('PTTL',KEYS[1])}",
        1, key, windowMs);
      return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetTime: Date.now() + ttl };
    } catch { /* bounded fallback below */ }
  }
  const now = Date.now();
  if (require('mongoose').connection.readyState === 1) {
    const Bucket=require('../models/RateBucket');
    try {await Bucket.updateOne({_id:key},{$setOnInsert:{count:0,expiresAt:new Date(now+windowMs)}},{upsert:true});}catch(error){if(error.code!==11000)throw error;}
    await Bucket.updateOne({_id:key,expiresAt:{$lte:new Date(now)}},{$set:{count:0,expiresAt:new Date(now+windowMs)}});
    const bucket=await Bucket.findOneAndUpdate({_id:key,count:{$lt:limit}},{$inc:{count:1}},{new:true});
    return {allowed:Boolean(bucket),remaining:bucket?limit-bucket.count:0,resetTime:bucket?bucket.expiresAt.getTime():now+windowMs};
  }
  for (const [k, v] of fallback) if (v.resetTime <= now) fallback.delete(k);
  if (!fallback.has(key) && fallback.size >= 10000) return { allowed: false, remaining: 0, resetTime: now + windowMs };
  const item = fallback.get(key) || { count: 0, resetTime: now + windowMs };
  item.count += 1;
  fallback.set(key, item);
  return { allowed: item.count <= limit, remaining: Math.max(0, limit - item.count), resetTime: item.resetTime };
};
const enhancedRateLimiter = () => async (req, res, next) => {
  if (req.user?.isPremium) return next();
  try {
    const limit = capabilities.free.conversionsPerHour;
    let result;
    if (req.user) {
      const now = new Date();
      await User.updateOne({ _id: req.user._id, $or: [{ hourResetTime: { $lte: new Date(Date.now() - 3600000) } }, { hourResetTime: null }] },
        { $set: { conversionsThisHour: 0, hourResetTime: now } });
      const updated = await User.findOneAndUpdate({ _id: req.user._id, conversionsThisHour: { $lt: limit } },
        { $inc: { conversionsThisHour: 1 } }, { new: true });
      result = { allowed: Boolean(updated), remaining: updated ? limit - updated.conversionsThisHour : 0 };
    } else result = await checkRateLimit(getRateLimitKey(req), limit, 3600000);
    res.set('X-RateLimit-Limit', String(limit));
    res.set('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) return res.status(429).json({ message: 'Hourly conversion limit reached. Please try again later or upgrade.', limitExceeded: true });
    next();
  } catch { res.status(503).json({ message: 'Usage checks are temporarily unavailable. Please retry.' }); }
};
const requestLimiter = rateLimit({ windowMs: 60000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false });
module.exports = { enhancedRateLimiter, checkUserConversionLimit: enhancedRateLimiter(), checkRateLimit, getRateLimitKey, requestLimiter };
