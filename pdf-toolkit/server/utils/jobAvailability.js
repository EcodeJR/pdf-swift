const { assertToolAvailable } = require('./operations');
const fs = require('fs').promises;

const waitForJobAvailability = async (job, {
  check = assertToolAvailable,
  now = Date.now,
  sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)),
  touch = (file, time) => fs.utimes(file, time, time),
} = {}) => {
  while (true) {
    if (now() - job.timestamp > 3600000) {
      job.discard();
      throw Object.assign(new Error('Queued upload expired. Please submit it again.'), { status: 410 });
    }
    try { await check(job.data.ocrType ? 'ocr' : job.data.conversionType); return; }
    catch (error) { if (error.status !== 503) throw error; }
    // Keep paused input out of age-based cleanup, while enforcing its original deadline.
    await touch(job.data.filePath, new Date(now()));
    await sleep(5000);
  }
};
module.exports = { waitForJobAvailability };
