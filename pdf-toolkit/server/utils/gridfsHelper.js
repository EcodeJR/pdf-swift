const mongoose = require('mongoose');
const fs = require('fs');
const { pipeline } = require('stream/promises');
let bucket;
const getBucket = () => { if (!bucket) throw new Error('GridFS not initialized'); return bucket; };
const objectId = id => new mongoose.Types.ObjectId(String(id));
const initGridFS = () => {
  if (mongoose.connection.readyState !== 1) throw new Error('MongoDB not connected');
  bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' });
  return { gridfsBucket: bucket };
};
const uploadToGridFS = async (filePath, filename, metadata = {}) => {
  const stream = getBucket().openUploadStream(filename, { metadata: { ...metadata, uploadDate: new Date() } });
  try { await pipeline(fs.createReadStream(filePath), stream); }
  catch (error) { await stream.abort().catch(() => {}); throw error; }
  return { fileId: stream.id, filename, metadata };
};
const getFileInfo = async id => {
  const files = await getBucket().find({ _id: objectId(id) }).toArray();
  if (!files.length) throw new Error('File not found in GridFS');
  return files[0];
};
const downloadFromGridFS = async (id, destination) => {
  await pipeline(getBucket().openDownloadStream(objectId(id)), fs.createWriteStream(destination));
  return destination;
};
const streamFromGridFS = async (id, res) => {
  const file = await getFileInfo(id);
  res.attachment(file.filename);
  res.set('Content-Length', String(file.length));
  await pipeline(getBucket().openDownloadStream(objectId(id)), res);
};
const deleteFromGridFS = async id => {
  const files = await getBucket().find({ _id: objectId(id) }).toArray();
  if (files.length) await getBucket().delete(objectId(id));
};
const listUserFiles = userId => getBucket().find({ 'metadata.userId': objectId(userId) }).toArray();
const cleanupExpiredFiles = async () => {
  const files = await getBucket().find({ 'metadata.expiresAt': { $lt: new Date(), $ne: null } }).toArray();
  for (const file of files) await deleteFromGridFS(file._id);
  return files.length;
};
module.exports = { initGridFS, uploadToGridFS, getFileInfo, downloadFromGridFS, streamFromGridFS,
  deleteFromGridFS, listUserFiles, cleanupExpiredFiles, isInitialized: () => Boolean(bucket),
  getGFS: getBucket, getGridFSBucket: getBucket };
