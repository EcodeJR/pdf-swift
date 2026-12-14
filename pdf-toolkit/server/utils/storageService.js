const fs = require('fs').promises;
const path = require('path');
const Conversion = require('../models/Conversion');
const User = require('../models/User');
const { uploadToGridFS, deleteFromGridFS } = require('./gridfsHelper');
const { issueDownloadToken } = require('./access');
const uploadsRoot = path.resolve(__dirname, '../uploads');
const safePath = filename => {
  if (!filename || path.basename(filename) !== filename || /[\\/\x00]/.test(filename)) throw new Error('Invalid file name');
  const resolved = path.resolve(uploadsRoot, filename);
  if (path.dirname(resolved) !== uploadsRoot) throw new Error('Invalid file path');
  return resolved;
};
const downloadUrl = (record, artifact) => {
  const resource = artifact.gridFsFileId ? `cloud:${artifact.gridFsFileId}` : `local:${artifact.filename}`;
  const url = artifact.gridFsFileId ? `/api/convert/download/cloud/${artifact.gridFsFileId}` : `/api/convert/download/${encodeURIComponent(artifact.filename)}`;
  return record.userId ? url : `${url}?token=${encodeURIComponent(issueDownloadToken(resource, record.expiresAt))}`;
};
const removeBytes = async record => {
  const artifacts = record.artifacts?.length ? record.artifacts : [{ filename: record.outputFileName, gridFsFileId: record.gridFsFileId }];
  for (const item of artifacts) {
    if (item.gridFsFileId) await deleteFromGridFS(item.gridFsFileId);
    if (item.filename) await fs.unlink(safePath(item.filename)).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
};

// The same finalizer is used by HTTP routes and queued conversions.
const finalizeOutput = async (req, type, result) => {
  const storageType = req.body.storageType || 'temporary';
  if (!['temporary', 'cloud'].includes(storageType) || (storageType === 'cloud' && !req.user)) throw Object.assign(new Error('Cloud storage requires authentication'), { status: 400 });
  const expiresAt = new Date(Date.now() + (storageType === 'cloud' ? 30 * 24 : 1) * 3600000);
  const names = [...new Set([result.fileName, ...(result.allImages || []).map(url => decodeURIComponent(url.split('/').pop()))])];
  const artifacts = [];
  let record;
  try {
    for (const filename of names) {
      const filePath = safePath(filename);
      const stats = await fs.stat(filePath);
      let gridFsFileId = null;
      if (storageType === 'cloud') {
        const stored = await uploadToGridFS(filePath, filename, { userId: req.user._id, expiresAt, storageType });
        gridFsFileId = stored.fileId;
      }
      artifacts.push({ filename, gridFsFileId, fileSize: stats.size });
    }
    record = await Conversion.create({ userId: req.user?._id || null, ipAddress: req.ip || 'worker', conversionType: type,
      originalFileName: req.file?.originalname || req.files?.[0]?.originalname || req.files?.file?.[0]?.originalname || 'document',
      outputFileName: result.fileName, fileSize: artifacts.reduce((n, a) => n + a.fileSize, 0),
      storageType, expiresAt, gridFsFileId: artifacts[0].gridFsFileId, artifacts,
      conversionTime: result.conversionTime || 0 });
    if (storageType === 'cloud') await Promise.all(artifacts.map(a => fs.unlink(safePath(a.filename))));
  } catch (error) {
    // Roll back partial uploads; never report a cloud file that was only saved locally.
    for (const item of artifacts) if (item.gridFsFileId) await deleteFromGridFS(item.gridFsFileId).catch(() => {});
    if (record) await Conversion.deleteOne({ _id: record._id }).catch(() => {});
    for (const filename of names) await fs.unlink(safePath(filename)).catch(() => {});
    throw error;
  }
  if (req.user) {
    const now=new Date();const month=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
    await User.updateOne({_id:req.user._id},[{$set:{totalConversions:{$add:[{$ifNull:['$totalConversions',0]},1]},
      conversionsThisMonth:{$add:[{$cond:[{$gte:['$monthResetTime',month]},{$ifNull:['$conversionsThisMonth',0]},0]},1]},monthResetTime:now}}]).catch(()=>{});
  }
  return { ...result, storageType, expiresAt, conversionId: record._id,
    downloadUrl: downloadUrl(record, artifacts[0]),
    ...(result.allImages ? { allImages: artifacts.map(a => downloadUrl(record, a)) } : {}) };
};
const withOutputStorage = (controller, type) => async (req, res) => {
  const send = res.json.bind(res);
  let pending;
  res.json = body => (pending = (async () => {
    if (res.statusCode >= 400 || !body?.fileName) return send(body);
    try { return send(await finalizeOutput(req, type, body)); }
    catch (error) { res.status(error.status || 500); return send({ message: 'Could not save the converted file. Please try again.' }); }
  })());
  try { await controller(req, res); if (pending) await pending; }
  finally {
    const files = req.file ? [req.file] : Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat();
    await Promise.all(files.map(file => file?.path ? fs.unlink(file.path).catch(() => {}) : null));
  }
};
module.exports = { safePath, removeBytes, downloadUrl, finalizeOutput, withOutputStorage };
