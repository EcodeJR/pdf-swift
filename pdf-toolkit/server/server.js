require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cron = require('node-cron');
const fs = require('fs').promises;
const path = require('path');
const http = require('http');
const socketIo = require('socket.io');
const connectDB = require('./config/db');
const errorHandler = require('./middleware/errorHandler');

const { cleanupOldFiles } = require('./utils/fileManager');
const { initGridFS, cleanupExpiredFiles } = require('./utils/gridfsHelper');
const { fingerprintMiddleware, blockCheckMiddleware } = require('./middleware/deviceFingerprint');
const { cleanOldJobs } = require('./utils/jobQueue');
const { initializeWorkers } = require('./utils/ocrService');
const { configureLibreOffice, verifyLibreOffice, getLibreOfficeVersion } = require('./utils/libreofficeConfig');

// Import routes
const authRoutes = require('./routes/auth');
const convertRoutes = require('./routes/convert');
const paymentRoutes = require('./routes/payment');
const userRoutes = require('./routes/user');
const jobRoutes = require('./routes/jobs');
const ocrRoutes = require('./routes/ocr');
const contactRoutes = require('./routes/contact');

// Initialize Express
const app = express();
const server = http.createServer(app);

// Initialize Socket.io
const io = socketIo(server, {
  cors: require('./config/cors'),
});

// Make io accessible to routes
app.set('io', io);

// Authenticate sockets and derive rooms from the authenticated identity.
io.use(async(socket,next)=>{
  try{
    const claim=require('jsonwebtoken').verify(socket.handshake.auth?.token,process.env.JWT_SECRET);
    const user=await require('./models/User').findById(claim.userId);
    if(!user||user.isSuspended||claim.aud||(claim.tokenVersion||0)!==(user.tokenVersion||0))return next(new Error('Unauthorized'));
    socket.data.userId=String(user._id);next();
  }catch{next(new Error('Unauthorized'));}
});
io.on('connection',socket=>socket.join('user:'+socket.data.userId));

// Connect to MongoDB
connectDB().then(async () => {
  // Initialize GridFS after successful DB connection
  try {
    initGridFS();
    console.log('✅ GridFS ready for cloud storage');
  } catch (error) {
    console.error('❌ GridFS initialization failed:', error);
  }

  // Configure LibreOffice for Word/Excel conversions
  try {
    configureLibreOffice();
    const isAccessible = await verifyLibreOffice();

    if (isAccessible) {
      const version = await getLibreOfficeVersion();
      console.log(`✅ LibreOffice ready: ${version}`);
    } else {
      console.warn('⚠️  LibreOffice not accessible - Word/Excel to PDF conversions may fail');
    }
  } catch (error) {
    console.error('❌ LibreOffice configuration failed:', error);
    console.warn('⚠️  Word/Excel to PDF conversions will not work without LibreOffice');
  }

  // Initialize OCR workers
  try {
    await initializeWorkers();
    console.log('✅ OCR workers initialized');
  } catch (error) {
    console.error('❌ OCR initialization failed:', error);
  }
});

// Initialize cloud upload after DB connection


// Security middleware
app.use(helmet());

// Enable trust proxy for correct IP detection behind load balancers (e.g. Render, Heroku)
app.set('trust proxy', 1);

// CORS configuration
app.use(cors(require('./config/cors')));

// Device fingerprinting middleware (before rate limiting)
app.use(fingerprintMiddleware);

// Check if device is blocked
app.use(blockCheckMiddleware);

// Body parser middleware
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf?.toString();
  }
}));
app.use(express.urlencoded({ extended: true }));

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdir(uploadsDir, { recursive: true }).catch(console.error);


// API Routes
app.get('/api/health',(req,res)=>res.status(require('mongoose').connection.readyState===1?200:503).json({ready:require('mongoose').connection.readyState===1}));
app.use('/api',(req,res,next)=>require('mongoose').connection.readyState===1?next():res.status(503).json({message:'Service is starting. Please retry shortly.'}));
app.get('/api/capabilities',async(req,res,next)=>{
  try { const operations = await require('./utils/operations').getOperations(); res.json({ ...require('./config/capabilities'), operations: { maintenance: operations.maintenance, maintenanceMessage: operations.maintenanceMessage, disabledTools: operations.disabledTools, registrationEnabled: operations.registrationEnabled, announcement: operations.announcement } }); }
  catch (error) { next(error); }
});
app.use('/api/admin', require('./routes/admin'));
app.use('/api/auth', authRoutes);
app.use('/api/convert', convertRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/user', userRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/ocr', ocrRoutes);
app.use('/api/contact', contactRoutes);

// Error handling middleware
app.use(errorHandler);

// Cleanup cron job - runs every hour
cron.schedule('*/5 * * * *', async () => {
  console.log('🧹 Running cleanup job...');

  try {
    const Conversion = require('./models/Conversion');
    for (const record of await Conversion.find({expiresAt:{$lte:new Date()}})) {
      await require('./utils/storageService').removeBytes(record);
      await Conversion.deleteOne({_id:record._id});
    }
    await require('./models/User').updateMany({isPremium:true,premiumExpiresAt:{$lte:new Date(),$ne:null}},{$set:{isPremium:false,subscriptionStatus:'expired'}});
    // Clean up local temporary files
    const uploadsPath = path.join(__dirname, 'uploads');
    const oneHour = 60 * 60 * 1000;
    const localResult = await cleanupOldFiles(uploadsPath, oneHour);
    await cleanupOldFiles(path.join(uploadsPath,'queued'),oneHour).catch(()=>{});
    console.log(`✅ Local cleanup: Deleted ${localResult.deleted} files, skipped ${localResult.skipped} active files.`);

    // Clean up expired GridFS files
    const gridfsDeleted = await cleanupExpiredFiles();
    console.log(`✅ GridFS cleanup: Deleted ${gridfsDeleted} expired files.`);

    // Clean up old jobs from queue
    if(require('./config/redis').status === 'ready') await cleanOldJobs();
    console.log(`✅ Job queue cleanup completed`);

    console.log('✅ Cleanup job completed successfully.');
  } catch (error) {
    console.error('❌ Cleanup job error:', error);
  }
});



// Start server with Socket.io
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`✅ Server running on port ${PORT}`);
  console.log(`✅ Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`✅ Socket.io enabled for real-time updates`);
  console.log(`🚀 Enhanced features: Job Queue | OCR | Advanced Rate Limiting`);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  await require('./utils/ocrService').terminateWorkers();
  await Promise.all([require('./utils/jobQueue').conversionQueue.close(),require('./utils/jobQueue').ocrQueue.close()]);
  await require('mongoose').disconnect();
  console.log('📦 Shutting down gracefully...');
  server.close(() => {
    console.log('✅ Server closed');
    process.exit(0);
  });
});
