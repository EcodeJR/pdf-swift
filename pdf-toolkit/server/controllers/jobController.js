const fs=require('fs').promises;
const path=require('path');
const crypto=require('crypto');
const {addConversionJob,addOcrJob,conversionQueue,ocrQueue}=require('../utils/jobQueue');
const {operations}=require('../utils/conversionService');
const {jobAccess,tokenHash}=require('../utils/access');
const queueFor=req=>req.query.type==='ocr'?ocrQueue:conversionQueue;
const findOwned=async(req,res)=>{
  const queue=queueFor(req);if(queue.client.status!=='ready')throw new Error('Queue unavailable');
  const job=await queue.getJob(req.params.jobId);
  if(!job||!jobAccess(req,job.data)){res.status(404).json({message:'Job not found'});return null;}
  return job;
};
const submit = isOcr => async(req,res)=>{
  let queuedPath;
  try{
    const type=isOcr?(req.body.ocrType||'extract-text-image'):req.body.conversionType;
    await require('../utils/operations').assertToolAvailable(isOcr ? 'ocr' : type);
    if(isOcr?!['extract-text-image','extract-text-pdf'].includes(type):!operations[type]) return res.status(400).json({message:'Unsupported operation'});
    let options=req.body.options||{};
    if(typeof options==='string')options=JSON.parse(options);
    if(!options||Array.isArray(options)||typeof options!=='object')return res.status(400).json({message:'Invalid options'});
    const queue=isOcr?ocrQueue:conversionQueue;
    if(queue.client.status!=='ready') return res.status(503).json({message:'Background processing is unavailable. Please use the tool directly.'});
    const work=path.resolve(__dirname,'../uploads/queued');
    await fs.mkdir(work,{recursive:true});
    queuedPath=path.join(work,crypto.randomUUID()+path.extname(req.file.filename));
    await fs.rename(req.file.path,queuedPath);
    const accessToken=crypto.randomBytes(32).toString('hex');
    const data={jobId:crypto.randomUUID(),filePath:queuedPath,fileName:req.file.originalname,fileSize:req.file.size,
      userId:req.user?._id?.toString(),accessTokenHash:tokenHash(accessToken),storageType:req.body.storageType||'temporary',options,ip:req.ip,
      ...(isOcr?{ocrType:type}:{conversionType:type})};
    const job=await (isOcr?addOcrJob:addConversionJob)(data,req.user?.isPremium?'high':'normal');
    queuedPath=null;
    res.status(202).json({jobId:job.id,status:'queued',...(!req.user?{accessToken}:{})});
  }catch(error){res.status(error.status || 500).json({message:error.status ? error.message : 'Could not queue the document'});}
  finally{if(queuedPath)await fs.unlink(queuedPath).catch(()=>{});if(req.file)await fs.unlink(req.file.path).catch(()=>{});}
};
exports.submitConversionJob=submit(false);
exports.submitOcrJob=submit(true);
exports.getJobStatus=async(req,res)=>{
  try{const job=await findOwned(req,res);if(!job)return;
    const state=await job.getState();
    res.json({status:state,progress:job.progress(),...(state==='completed'?{result:job.returnvalue}:{}),...(state==='failed'?{message:'Processing failed. Please retry with a supported document.'}:{})});
  }catch{res.status(503).json({message:'Job status unavailable'});}
};
exports.getJobResult=async(req,res)=>{
  try{const job=await findOwned(req,res);if(!job)return;
    if(await job.getState()!=='completed')return res.status(409).json({message:'Job is not complete'});
    // Return protected download URLs or OCR data; never expose worker filesystem paths.
    res.json(job.returnvalue);
  }catch{res.status(503).json({message:'Job result unavailable'});}
};
exports.cancelJob=async(req,res)=>{
  try{const job=await findOwned(req,res);if(!job)return;
    if(['active','completed'].includes(await job.getState()))return res.status(409).json({message:'This job can no longer be cancelled'});
    await job.remove();await fs.unlink(job.data.filePath).catch(()=>{});
    res.json({message:'Job cancelled'});
  }catch{res.status(503).json({message:'Could not cancel job'});}
};
exports.getUserJobs=async(req,res)=>{
  try{
    const limit=Math.min(100,Math.max(1,Number(req.query.limit)||10));
    if(conversionQueue.client.status!=='ready'||ocrQueue.client.status!=='ready')return res.status(503).json({message:'Job history unavailable'});
    const batches=await Promise.all([conversionQueue,ocrQueue].map(q=>q.getJobs(['completed','failed','active','waiting','delayed'],0,-1)));
    const jobs=batches.flat().filter(j=>String(j.data.userId)===String(req.user._id)).sort((a,b)=>b.timestamp-a.timestamp).slice(0,limit);
    res.json({jobs:await Promise.all(jobs.map(async j=>({jobId:j.id,status:await j.getState(),progress:j.progress(),createdAt:j.timestamp,conversionType:j.data.conversionType||j.data.ocrType})))});
  }catch{res.status(503).json({message:'Job history unavailable'});}
};
