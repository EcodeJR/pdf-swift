require('dotenv').config();
const fs=require('fs').promises;
const {conversionQueue,ocrQueue}=require('./utils/jobQueue');
const {executeConversion}=require('./utils/conversionService');
const {extractTextFromImage,extractTextFromPdf,terminateWorkers}=require('./utils/ocrService');
const connectDB=require('./config/db');
const {initGridFS}=require('./utils/gridfsHelper');
const processJob = handler => async job => {
  try {
    // Hold queued inputs while a tool is paused; do not spend retries on maintenance.
    // Bull renews the active job lock while this promise waits.
    await require('./utils/jobAvailability').waitForJobAvailability(job);
    if (job.data.userId) {
      const user = await require('./models/User').findById(job.data.userId).select('isSuspended');
      if (!user || user.isSuspended) throw Object.assign(new Error('Account is unavailable.'), { status: 403 });
    }
    if(Date.now()-job.timestamp>3600000){job.discard();throw new Error('Queued upload expired. Please submit it again.');}
    const now=new Date();await fs.utimes(job.data.filePath,now,now);
    await job.progress(5);
    const result=await handler(job);
    await job.progress(100);
    await fs.unlink(job.data.filePath).catch(()=>{});
    return result;
  } catch(error) {
    if(error.status && error.status<500)job.discard();
    if(job.attemptsMade+1>=job.opts.attempts || job._discarded) await fs.unlink(job.data.filePath).catch(()=>{});
    throw error;
  }
};
(async()=>{
  await connectDB();initGridFS();
  conversionQueue.process(2,processJob(job=>executeConversion(job.data)));
  ocrQueue.process(1,processJob(job=>{
    const fn=job.data.ocrType==='extract-text-pdf'?extractTextFromPdf:extractTextFromImage;
    return fn(job.data.filePath,{...job.data.options,onProgress:n=>job.progress(n)});
  }));
})().catch(()=>{console.error('Worker initialization failed');process.exit(1);});
process.on('SIGTERM',async()=>{await Promise.all([conversionQueue.close(),ocrQueue.close()]);await terminateWorkers();await require('mongoose').disconnect();process.exit(0);});
