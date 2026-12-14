const fs = require('fs').promises;

const path = require('path');
const { PDFDocument, rgb, StandardFonts, degrees } = require('pdf-lib');
const xlsx = require('xlsx');
const sharp = require('sharp');
const muhammara = require('muhammara');
// const { convert } = require('pdf-poppler'); // [REMOVED] Breaks on Linux



// LibreOffice path for Windows
// LibreOffice path for Windows/Linux


// Poppler path for Windows/Linux

// pdftoppm is usually in the PATH, but users can override via POPPLER_PATH





const Conversion = require('../models/Conversion');

const { lockFileWithTimeout, unlockFile } = require('../utils/fileManager');
const { streamFromGridFS } = require('../utils/gridfsHelper');


// Helper to calculate protection flag
const calculateProtectionFlag = (permissions) => {
  if (!permissions) return 4; // Default: Print allowed (Bit 3)

  let flag = 0;
  // Bit 3: Print
  if (permissions.print) flag |= 4;
  // Bit 4: Modify
  if (permissions.modify) flag |= 8;
  // Bit 5: Copy/Extract
  if (permissions.copy) flag |= 16;
  // Bit 6: Add/Modify Annotations
  if (permissions.annotate) flag |= 32;
  // Bit 9: Fill Forms
  if (permissions.fillForms) flag |= 256;
  // Bit 10: Extract for accessibility
  if (permissions.accessibility) flag |= 512;
  // Bit 11: Assemble
  if (permissions.assemble) flag |= 1024;
  // Bit 12: High Res Print
  if (permissions.highResPrint) flag |= 2048;

  return flag;
};

const parseJsonField = (value, fallback) => {
  if (typeof value === 'undefined' || value === null || value === '') {
    return fallback;
  }

  if (typeof value === 'string') {
    return JSON.parse(value);
  }

  return value;
};

const {runPythonScript,runPythonJson,renderPdfPages}=require('../utils/pythonService');

const toRgbColor = (color, defaultColor = rgb(0, 0, 0)) => {
  if (!color) return defaultColor;

  if (typeof color === 'object' && typeof color.r === 'number' && typeof color.g === 'number' && typeof color.b === 'number') {
    return rgb(color.r, color.g, color.b);
  }

  return defaultColor;
};



const isPdfTextObject = (item) => item && ['i-text', 'textbox', 'text'].includes(item.type);



const extractDataUrl = (value) => {
  if (!value || typeof value !== 'string') return null;
  const match = value.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase(),
    bytes: Buffer.from(match[2], 'base64')
  };
};



const { drawCanvasPageOverlay, removalRegions, getFont, validateGlyphs } = require('../utils/editorExport');
const { run, popplerPath, convertOffice } = require('../utils/subprocess');

// Helper function to track conversion
// Output persistence and statistics are finalized once by withOutputStorage.
const trackConversion = async () => {};

// PDF to Word Converter
exports.pdfToWord = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const outputDir = path.join(__dirname, '../uploads');
    const outputFileName = req.file.filename.replace(path.extname(req.file.filename), "") + ".docx";
    const outputPath = path.join(outputDir, outputFileName);

    // Check local file existence before convert
    await fs.access(req.file.path);

    // Convert using Python pdf2docx
    try {
      const pythonScript = path.join(__dirname, '../utils/pdfToWord.py');
      await runPythonScript(pythonScript, [req.file.path, outputPath]);
    } catch (error) {
      console.error('Python PDF to Word conversion error:', error.message);
      if (error.attempts) console.error('Python attempts:', error.attempts.join(' | '));
      // Log stderr if available for debugging
      if (error.stderr) console.error('Python stderr:', error.stderr);
      throw new Error('Conversion failed. Please install Python or set PYTHON_EXECUTABLE, then try again.');
    }

    // Check if output exists
    try {
      await fs.access(outputPath);
    } catch (e) {
      throw new Error('Output file was not generated.');
    }

    // Get file stats
    const stats = await fs.stat(outputPath);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'pdf-to-word',
      req.file.originalname,
      outputFileName,
      stats.size,
      req.body.storageType || 'temporary'
    );

    // Clean up original PDF
    await fs.unlink(req.file.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: 'PDF converted to Word successfully',
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: stats.size,
      conversionTime
    });
  } catch (error) {
    console.error('PDF to Word error:', error);
    // Cleanup on error
    try { if (req.file) await fs.unlink(req.file.path); } catch (e) { }
    res.status(500).json({ message: 'Error converting PDF to Word', error: error.message });
  }
};

// PDF to Excel Converter
exports.pdfToExcel = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const outputDir = path.join(__dirname, '../uploads');
    const outputFileName = req.file.filename.replace(path.extname(req.file.filename), "") + ".xlsx";
    const outputPath = path.join(outputDir, outputFileName);

    const work=await fs.mkdtemp(path.join(require('os').tmpdir(),'pdfswift-tables-'));
    try {
      const json=path.join(work,'tables.json');
      await runPythonScript(path.join(__dirname,'../utils/extractPdfTables.py'),[req.file.path,json]);
      const tables=JSON.parse(await fs.readFile(json,'utf8'));
      const workbook=xlsx.utils.book_new();
      tables.forEach((table,index)=>xlsx.utils.book_append_sheet(workbook,xlsx.utils.aoa_to_sheet(table.rows),'Page '+table.page+' Table '+(index+1)));
      xlsx.writeFile(workbook,outputPath);
    } finally {await fs.rm(work,{recursive:true,force:true});}

    // Check if output exists
    try {
      await fs.access(outputPath);
    } catch (e) {
      throw new Error('Output file was not generated.');
    }

    // Get file size
    const stats = await fs.stat(outputPath);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'pdf-to-excel',
      req.file.originalname,
      outputFileName,
      stats.size,
      req.body.storageType || 'temporary'
    );

    // Clean up original PDF
    await fs.unlink(req.file.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: 'PDF converted to Excel successfully',
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: stats.size,
      conversionTime
    });
  } catch (error) {
    console.error('PDF to Excel error:', error);
    // Cleanup
    try { if (req.file) await fs.unlink(req.file.path); } catch (e) { }
    res.status(500).json({ message: 'Error converting PDF to Excel', error: error.message });
  }
};

// Compress PDF
exports.compressPdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const { compressionLevel } = req.body; // 'basic' or 'strong'
    const outputFileName = req.file.filename.replace(path.extname(req.file.filename), "") + "-compressed.pdf";
    const outputPath = path.join(__dirname, '../uploads', outputFileName);
    let compressedBytes;
    let originalSize;

    if (compressionLevel === 'strong') {
      const input=await fs.readFile(req.file.path);originalSize=input.length;
      const gs=process.env.GHOSTSCRIPT_PATH || (process.platform==='win32'?'gswin64c':'gs');
      await run(gs,['-sDEVICE=pdfwrite','-dCompatibilityLevel=1.6','-dPDFSETTINGS=/ebook','-dNOPAUSE','-dBATCH','-dSAFER','-sOutputFile='+outputPath,req.file.path]);
      compressedBytes=await fs.readFile(outputPath);
    } else {
      // BASIC COMPRESSION (Default)
      const pdfBuffer = await fs.readFile(req.file.path);
      originalSize = pdfBuffer.length;
      const pdfDoc = await PDFDocument.load(pdfBuffer);

      // Save with compression options
      compressedBytes = await pdfDoc.save({
        useObjectStreams: true,
        addDefaultPage: false,
        objectsPerTick: 50
      });

      await fs.writeFile(outputPath, compressedBytes);
    }

    const original=await fs.readFile(req.file.path);
    if(compressedBytes.length >= original.length){compressedBytes=original;await fs.writeFile(outputPath,original);}
    const compressedSize = compressedBytes.length;
    const reductionPercent = ((originalSize - compressedSize) / originalSize * 100).toFixed(2);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'compress-pdf',
      req.file.originalname,
      outputFileName,
      compressedSize,
      req.body.storageType || 'temporary'
    );

    // Clean up original PDF
    await fs.unlink(req.file.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: 'PDF compressed successfully',
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      originalSize,
      compressedSize,
      reductionPercent,
      conversionTime
    });
  } catch (error) {
    console.error('Compress PDF error:', error);
    res.status(500).json({ message: 'Error compressing PDF', error: error.message });
  }
};

// Merge PDFs
exports.mergePdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.files || req.files.length < 2) {
      return res.status(400).json({ message: 'Please upload at least 2 PDF files to merge' });
    }

    if (req.files.length > 10) {
      return res.status(400).json({ message: 'Maximum 10 files allowed for merging' });
    }

    // Create merged PDF
    const mergedPdf = await PDFDocument.create();

    // Load and merge each PDF with validation
    const failedFiles = [];
    for (const file of req.files) {
      const pdfBuffer = await fs.readFile(file.path);

      try {
        const pdf = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
        const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
        copiedPages.forEach(page => mergedPdf.addPage(page));
      } catch (loadError) {
        console.error(`Failed to load PDF: ${file.originalname}`, loadError.message);
        failedFiles.push(file.originalname);
      }

      // Clean up individual file
      await fs.unlink(file.path);
    }

    // If all files failed, return error
    if (failedFiles.length === req.files.length) {
      return res.status(400).json({
        message: 'All uploaded files are invalid or corrupted PDFs.',
        failedFiles
      });
    }

    // If some files failed, warn but continue
    if (failedFiles.length > 0) {
      console.warn(`Some files could not be merged: ${failedFiles.join(', ')}`);
    }

    const mergedBytes = await mergedPdf.save();
    const outputFileName = `merged-pdf-swift-${Date.now()}.pdf`;
    const outputPath = path.join(__dirname, '../uploads', outputFileName);

    await fs.writeFile(outputPath, mergedBytes);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'merge-pdf',
      req.files.map(f => f.originalname).join(', '),
      outputFileName,
      mergedBytes.length,
      req.body.storageType || 'temporary'
    );

    const conversionTime = Date.now() - startTime;

    res.json({
      message: `${req.files.length} PDFs merged successfully`,
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: mergedBytes.length,
      conversionTime
    });
  } catch (error) {
    console.error('Merge PDF error:', error);

    // Clean up files on error
    if (req.files) {
      for (const file of req.files) {
        try {
          await fs.unlink(file.path);
        } catch (e) { }
      }
    }

    res.status(500).json({ message: 'Error merging PDFs', error: error.message });
  }
};

// Split PDF
exports.splitPdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const { pageRange } = req.body;
    if (!pageRange) {
      return res.status(400).json({ message: 'Please specify page range (e.g., "1-3" or "1,3,5")' });
    }

    const pdfBuffer = await fs.readFile(req.file.path);
    const pdfDoc = await PDFDocument.load(pdfBuffer);
    const totalPages = pdfDoc.getPageCount();

    // Parse page range
    let pagesToExtract = [];
    if (pageRange.includes('-')) {
      const [start, end] = pageRange.split('-').map(n => parseInt(n));
      for (let i = start; i <= end && i <= totalPages; i++) {
        pagesToExtract.push(i - 1); // 0-indexed
      }
    } else {
      pagesToExtract = pageRange.split(',').map(n => parseInt(n) - 1);
    }

    // Create new PDF with selected pages
    const newPdf = await PDFDocument.create();
    const copiedPages = await newPdf.copyPages(pdfDoc, pagesToExtract);
    copiedPages.forEach(page => newPdf.addPage(page));

    const splitBytes = await newPdf.save();
    const outputFileName = req.file.filename.replace(path.extname(req.file.filename), "") + "-split.pdf";
    const outputPath = path.join(__dirname, '../uploads', outputFileName);

    await fs.writeFile(outputPath, splitBytes);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'split-pdf',
      req.file.originalname,
      outputFileName,
      splitBytes.length,
      req.body.storageType || 'temporary'
    );

    // Clean up original PDF
    await fs.unlink(req.file.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: `PDF split successfully (pages ${pageRange})`,
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: splitBytes.length,
      pagesExtracted: pagesToExtract.length,
      conversionTime
    });
  } catch (error) {
    console.error('Split PDF error:', error);
    res.status(500).json({ message: 'Error splitting PDF', error: error.message });
  }
};

// JPG to PDF Converter
exports.jpgToPdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: 'No images uploaded' });
    }

    const pdfDoc = await PDFDocument.create();

    for (const file of req.files) {
      let imageBytes = await fs.readFile(file.path);

      // Resize if needed, but preserve format
      let resized;
      let image;

      if (file.mimetype === 'image/png') {
        // Keep PNG format
        resized = await sharp(imageBytes)
          .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
          .png({ quality: 90 })
          .toBuffer();
        image = await pdfDoc.embedPng(resized);
      } else {
        // Convert to JPEG for JPG, JPEG, and other formats
        resized = await sharp(imageBytes)
          .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 90 })
          .toBuffer();
        image = await pdfDoc.embedJpg(resized);
      }


      const page = pdfDoc.addPage([image.width, image.height]);
      page.drawImage(image, {
        x: 0,
        y: 0,
        width: image.width,
        height: image.height
      });

      // Clean up individual file
      await fs.unlink(file.path);
    }

    const pdfBytes = await pdfDoc.save();
    const outputFileName = `converted-pdf-swift-${Date.now()}.pdf`;
    const outputPath = path.join(__dirname, '../uploads', outputFileName);

    await fs.writeFile(outputPath, pdfBytes);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'jpg-to-pdf',
      req.files.map(f => f.originalname).join(', '),
      outputFileName,
      pdfBytes.length,
      req.body.storageType || 'temporary'
    );

    const conversionTime = Date.now() - startTime;

    res.json({
      message: `${req.files.length} image(s) converted to PDF successfully`,
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: pdfBytes.length,
      conversionTime
    });
  } catch (error) {
    console.error('JPG to PDF error:', error);

    // Clean up files on error
    if (req.files) {
      for (const file of req.files) {
        try {
          await fs.unlink(file.path);
        } catch (e) { }
      }
    }

    res.status(500).json({ message: 'Error converting images to PDF', error: error.message });
  }
};

// Download file
exports.downloadFile = async (req, res) => {
  try {
    const { safePath } = require('../utils/storageService');
    const filename = req.params.filename;
    const filePath = safePath(filename);
    const record = await Conversion.findOne({ $or: [{ outputFileName: filename }, { 'artifacts.filename': filename }] });
    if (!require('../utils/access').canAccess(req, record, 'local:' + filename) || record?.storageType === 'cloud') return res.status(404).json({ message: 'File not found or expired' });
    await fs.access(filePath);
    res.set('Cache-Control', 'private, no-store');
    lockFileWithTimeout(filename, 5 * 60 * 1000);
    res.download(filePath, filename, error => { unlockFile(filename); if (error && !res.headersSent) res.status(404).json({ message: 'File not found or expired' }); });
  } catch { res.status(404).json({ message: 'File not found or expired' }); }
};

// PDF to JPG Converter
exports.pdfToJpg = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const pdfPath = req.file.path;
    const outputDir = path.join(__dirname, '../uploads');
    const baseFileName = path.basename(req.file.filename, '.pdf');

    // PDF to image conversion options
    const opts = {
      format: 'jpeg',
      out_dir: outputDir,
      out_prefix: baseFileName,
      page: null // Convert all pages
    };

    const renderWork=await fs.mkdtemp(path.join(require('os').tmpdir(),'pdfswift-images-'));
    try {
      const source=await PDFDocument.load(await fs.readFile(pdfPath));
      const rendered=await renderPdfPages(pdfPath,source.getPages().map((_,i)=>i+1),renderWork,'jpg',3000);
      for(const item of rendered)await fs.copyFile(item.path,path.join(outputDir,baseFileName+'-'+item.page+'.jpg'));
    } finally {await fs.rm(renderWork,{recursive:true,force:true});}

    // Find generated image files
    const files = await fs.readdir(outputDir);
    const imageFiles = files.filter(f => f.startsWith(baseFileName + '-') && f.endsWith('.jpg')).sort((a,b) => Number(a.match(/-(\d+)\.jpg$/)?.[1]) - Number(b.match(/-(\d+)\.jpg$/)?.[1]));

    if (imageFiles.length === 0) {
      throw new Error('No images generated from PDF');
    }

    // Use the first image as the primary output
    const originalName = path.parse(req.file.originalname).name;
    const outputFileName = `${baseFileName}-1.jpg`;
    const outputPath = path.join(outputDir, outputFileName);

    // Rename the generated file to match our target name if needed
    if (imageFiles[0] !== outputFileName) {
      await fs.rename(path.join(outputDir, imageFiles[0]), outputPath);
    }
    const stats = await fs.stat(outputPath);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'pdf-to-jpg',
      req.file.originalname,
      outputFileName,
      stats.size,
      req.body.storageType || 'temporary'
    );

    // Clean up original PDF
    await fs.unlink(pdfPath);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: `PDF converted to ${imageFiles.length} JPG image(s) successfully`,
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: stats.size,
      pageCount: imageFiles.length,
      conversionTime,
      allImages: imageFiles.map((f,i) => `/api/convert/download/${i === 0 ? outputFileName : f}`)
    });
  } catch (error) {
    console.error('PDF to JPG error:', error);
    res.status(500).json({
      message: 'Error converting PDF to JPG. Please ensure the PDF is valid.',
      error: error.message
    });
  }
};

// Word to PDF Converter
// Word to PDF Converter
exports.wordToPdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    // Validate file is not empty
    const stats = await fs.stat(req.file.path);
    if (stats.size === 0) {
      await fs.unlink(req.file.path);
      return res.status(400).json({
        message: 'Error: Uploaded file is empty. Please select a valid Word document.'
      });
    }

    const outputDir = path.join(__dirname, '../uploads');
    const outputFileName = req.file.filename.replace(path.extname(req.file.filename), "") + ".pdf";
    const outputPath = path.join(outputDir, outputFileName);

    // Convert to PDF using direct soffice execution
    try {
      await convertOffice(req.file.path, outputDir, 'pdf');
    } catch (error) {
      console.error('LibreOffice conversion error:', error.message);

      // Clean up original file
      try {
        await fs.unlink(req.file.path);
      } catch (e) { }

      return res.status(503).json({
        message: 'LibreOffice service is unavailable. Please ensure LibreOffice is installed.',
        details: error.message
      });
    }

    // Check if output file exists and is not empty
    try {
      const pdfStats = await fs.stat(outputPath);
      if (pdfStats.size === 0) {
        throw new Error('Output PDF is empty');
      }
    } catch (e) {
      // Clean up original file
      try {
        await fs.unlink(req.file.path);
      } catch (cleanupErr) { }

      return res.status(400).json({
        message: 'Conversion failed. Please ensure your Word document is valid.'
      });
    }

    // Read the generated PDF to buffer (optional, but good for consistency if we wanted to stream, but here we just leave it on disk)
    // Actually, trackConversion expects fileSize.
    const pdfStats = await fs.stat(outputPath);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'word-to-pdf',
      req.file.originalname,
      outputFileName,
      pdfStats.size,
      req.body.storageType || 'temporary'
    );

    // Clean up original file
    await fs.unlink(req.file.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: 'Word document converted to PDF successfully',
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: pdfStats.size,
      conversionTime
    });
  } catch (error) {
    console.error('Word to PDF error:', error);

    // Cleanup on error
    if (req.file) {
      try {
        await fs.unlink(req.file.path);
      } catch (e) { }
    }

    res.status(500).json({
      message: 'Error converting Word to PDF.',
      error: error.message
    });
  }
};

// Excel to PDF Converter
// Excel to PDF Converter
exports.excelToPdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    // Validate file is not empty
    const stats = await fs.stat(req.file.path);
    if (stats.size === 0) {
      await fs.unlink(req.file.path);
      return res.status(400).json({
        message: 'Error: Uploaded file is empty. Please select a valid Excel spreadsheet.'
      });
    }

    const outputDir = path.join(path.parse(__dirname).dir, 'uploads');
    const outputFileName = req.file.filename.replace(path.extname(req.file.filename), "") + ".pdf";
    const outputPath = path.join(outputDir, outputFileName);

    // Convert to PDF using direct soffice execution
    try {
      await convertOffice(req.file.path, outputDir, 'pdf');
    } catch (error) {
      console.error('LibreOffice conversion error:', error.message);

      // Clean up original file
      try {
        await fs.unlink(req.file.path);
      } catch (e) { }

      return res.status(503).json({
        message: 'LibreOffice service is unavailable. Please ensure LibreOffice is installed.',
        details: error.message
      });
    }

    // Check if output file exists and is not empty
    try {
      const pdfStats = await fs.stat(outputPath);
      if (pdfStats.size === 0) {
        throw new Error('Output PDF is empty');
      }
    } catch (e) {
      // Clean up original file
      try {
        await fs.unlink(req.file.path);
      } catch (cleanupErr) { }

      return res.status(400).json({
        message: 'Conversion failed. Please ensure your Excel spreadsheet is valid.'
      });
    }

    const pdfStats = await fs.stat(outputPath);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'excel-to-pdf',
      req.file.originalname,
      outputFileName,
      pdfStats.size,
      req.body.storageType || 'temporary'
    );

    // Clean up original file
    await fs.unlink(req.file.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: 'Excel spreadsheet converted to PDF successfully',
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: pdfStats.size,
      conversionTime
    });
  } catch (error) {
    console.error('Excel to PDF error:', error);

    // Cleanup on error
    if (req.file) {
      try {
        await fs.unlink(req.file.path);
      } catch (e) { }
    }

    res.status(500).json({
      message: 'Error converting Excel to PDF.',
      error: error.message
    });
  }
};

// PDF Editor - Canvas-based content reconstruction
exports.editPdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No PDF file uploaded' });
    }


    let canvasData = null;
    let texts = [];
    let images = [];
    let annotations = [];
    let watermark = null;
    let rotate = null;

    try {
      canvasData = parseJsonField(req.body.canvasData, null);
      texts = parseJsonField(req.body.texts, []);
      images = parseJsonField(req.body.images, []);
      annotations = parseJsonField(req.body.annotations, []);
      watermark = parseJsonField(req.body.watermark, null);
      rotate = parseJsonField(req.body.rotate, null);
    } catch (parseError) {
      console.error('Error parsing edit data:', parseError);
      return res.status(400).json({ message: 'Invalid edit data format' });
    }

    const pdfBytes = await fs.readFile(req.file.path);
    const pdfDoc = await PDFDocument.load(pdfBytes);
    let editedPdfBytes;



    if (canvasData?.pages?.length) {

      const plan = require('../utils/editorDocument').planEditorDocument(canvasData, pdfDoc.getPageCount());
      const regions = removalRegions(plan.sourcePages, pdfDoc.getPages());
      let preparedBytes = pdfBytes;
      if (regions.length) {
        const work = await fs.mkdtemp(path.join(require('os').tmpdir(), 'pdfswift-edit-'));
        try {
          const instructions = path.join(work, 'regions.json');
          const prepared = path.join(work, 'prepared.pdf');
          await fs.writeFile(instructions, JSON.stringify(regions));
          await runPythonScript(path.join(__dirname, '../utils/removePdfText.py'), [req.file.path, prepared, instructions]);
          preparedBytes = await fs.readFile(prepared);
        } finally { await fs.rm(work, { recursive: true, force: true }); }
      }
      const rebuiltPdfDoc = await PDFDocument.load(preparedBytes);
      if (canvasData.pages.some(page => page.objects?.some(item => /^PDFSwiftFont/.test(item.fontFamily || '') || item.glyphs?.some(g => /^PDFSwiftFont/.test(g.style?.fontFamily || ''))))) {
        const source = await runPythonJson(path.join(__dirname, '../utils/editorSource.py'), [req.file.path, '--fonts-only']);
        require('../utils/editorExport').setSourceFonts(rebuiltPdfDoc, source.fonts);
      }
      for (const page of plan.added) rebuiltPdfDoc.addPage([page.width, page.height]);

      const rebuiltPages = rebuiltPdfDoc.getPages();
      for (let index = 0; index < canvasData.pages.length; index += 1) {
        const pageData = canvasData.pages[index];
        const explicitPageNumber = Number(pageData?.pageNumber);
        const targetPageIndex = Number.isFinite(explicitPageNumber) && explicitPageNumber > 0
          ? explicitPageNumber - 1
          : index;
        const targetPage = rebuiltPages[targetPageIndex];

        if (!targetPage || !pageData) continue;
        try {
          await drawCanvasPageOverlay(targetPage, pageData, rebuiltPdfDoc);

        } catch (overlayError) {
          console.error(`[DEBUG] editPdf: Page ${targetPageIndex} overlay failed:`, overlayError);
          throw overlayError;
        }
      }


      while(rebuiltPdfDoc.getPageCount()>plan.outputPageCount)rebuiltPdfDoc.removePage(rebuiltPdfDoc.getPageCount()-1);
      editedPdfBytes = await rebuiltPdfDoc.save();


      try {
        await PDFDocument.load(editedPdfBytes);

      } catch (validationError) {
        console.error(`[DEBUG] editPdf: PDF validation failed:`, validationError);
        throw new Error(`Generated PDF failed validation: ${validationError.message}`);
      }
    } else {
      const pages = pdfDoc.getPages();

      for (const textItem of texts) {
        if (!textItem?.text || typeof textItem.text !== 'string') continue;
        const page = pages[textItem.page || 0];
        if (!page) continue;
        const { height } = page.getSize();
        const fontSize = Number(textItem.size || 12);
        const font = await getFont(pdfDoc, {fontWeight:textItem.bold?'bold':'normal',fontStyle:textItem.italic?'italic':'normal'});
        const cleanText = textItem.text;
        validateGlyphs(font, cleanText);
        if (!cleanText.length) continue;

        page.drawText(cleanText, {
          x: Number(textItem.x || 0),
          y: height - Number(textItem.y || 0) - fontSize,
          size: fontSize,
          color: toRgbColor(textItem.color, rgb(0, 0, 0)),
          font
        });
      }

      for (const imgItem of images) {
        const page = pages[imgItem.page || 0];
        if (!page || !imgItem.imageData) continue;
        const source = extractDataUrl(imgItem.imageData);
        if (!source) continue;
        const image = source.mimeType === 'png' ? await pdfDoc.embedPng(source.bytes) : await pdfDoc.embedJpg(source.bytes);
        page.drawImage(image, {
          x: Number(imgItem.x || 0),
          y: page.getSize().height - Number(imgItem.y || 0) - Number(imgItem.height || 100),
          width: Number(imgItem.width || 100),
          height: Number(imgItem.height || 100)
        });
      }

      for (const annotation of annotations) {
        const page = pages[annotation.page || 0];
        if (!page) continue;
        const { height } = page.getSize();
        const annotationColor = toRgbColor(annotation.color, rgb(1, 1, 0));
        const borderColor = annotation.borderColor ? toRgbColor(annotation.borderColor, rgb(0, 0, 0)) : undefined;
        const opacity = Number(annotation.opacity || 0.3);

        if (annotation.type === 'rectangle' || annotation.type === 'highlight') {
          page.drawRectangle({
            x: Number(annotation.x || 0),
            y: height - Number(annotation.y || 0) - Number(annotation.height || 0),
            width: Number(annotation.width || 0),
            height: Number(annotation.height || 0),
            color: annotationColor,
            opacity,
            borderColor,
            borderWidth: Number(annotation.borderWidth || 1)
          });
        }

        if (annotation.type === 'circle') {
          page.drawEllipse({
            x: Number(annotation.x || 0) + Number(annotation.width || 0) / 2,
            y: height - Number(annotation.y || 0) - Number(annotation.height || 0) / 2,
            xScale: Number(annotation.width || 0) / 2,
            yScale: Number(annotation.height || 0) / 2,
            color: annotationColor,
            opacity,
            borderColor,
            borderWidth: Number(annotation.borderWidth || 1)
          });
        }

        if (annotation.type === 'line') {
          page.drawLine({
            start: { x: Number(annotation.x || 0), y: height - Number(annotation.y || 0) },
            end: { x: Number(annotation.x2 || 0), y: height - Number(annotation.y2 || 0) },
            thickness: Number(annotation.thickness || 2),
            color: annotationColor
          });
        }
      }

      if (watermark && watermark.text) {
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const watermarkColor = toRgbColor(watermark.color, rgb(0.5, 0.5, 0.5));
        const rotationAngle = typeof watermark.rotation === 'object'
          ? (watermark.rotation.angle || 45)
          : (watermark.rotation || 45);

        pages.forEach(page => {
          const { width, height } = page.getSize();
          page.drawText(watermark.text, {
            x: width / 2 - (watermark.text.length * 10),
            y: height / 2,
            size: watermark.size || 50,
            color: watermarkColor,
            opacity: watermark.opacity || 0.3,
            rotate: degrees(rotationAngle),
            font
          });
        });
      }

      if (rotate) {
        const page = pages[rotate.page];
        if (page) {
          const currentRotation = page.getRotation().angle;
          page.setRotation({ angle: currentRotation + (rotate.degrees || 90) });
        }
      }

      editedPdfBytes = await pdfDoc.save();
    }

    // Save the edited PDF
    const outputFileName = req.file.filename.replace(path.extname(req.file.filename), "") + "-edited.pdf";
    const outputPath = path.join(__dirname, '../uploads', outputFileName);

    await fs.writeFile(outputPath, editedPdfBytes);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'edit-pdf',
      req.file.originalname,
      outputFileName,
      editedPdfBytes.length,
      req.body.storageType || 'temporary'
    );

    // Clean up original file
    await fs.unlink(req.file.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: canvasData?.pages?.length ? 'Canvas PDF edited successfully' : 'PDF edited successfully',
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: editedPdfBytes.length,
      conversionTime,
      editsApplied: {
        pages: canvasData?.pages?.length || 0,
        texts: canvasData?.pages?.reduce((count, page) => count + (page?.objects || []).filter(isPdfTextObject).length, 0) || texts.length,
        images: canvasData?.pages?.reduce((count, page) => count + (page?.objects || []).filter(item => item?.type === 'image').length, 0) || images.length,
        annotations: canvasData?.pages?.reduce((count, page) => count + (page?.objects || []).filter(item => ['rect', 'circle', 'line', 'path'].includes(item?.type)).length, 0) || annotations.length,
        watermark: watermark ? true : false,
        rotated: rotate ? true : false
      }
    });
  } catch (error) {
    console.error('PDF editing error:', error);
    res.status(500).json({
      message: error.message?.startsWith('The export font') || error.message?.startsWith('The original font') || error.message?.startsWith('Invalid editor') ? error.message : 'Could not edit this PDF. Native text replacement requires Python and the configured PDF dependencies.',
      error: error.message
    });
  }
};

// Protect PDF
exports.protectPdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const { password } = req.body;
    if (!password) {
      return res.status(400).json({ message: 'Password is required' });
    }

    const outputFileName = req.file.filename.replace(path.extname(req.file.filename), "") + "-protected.pdf";
    const outputPath = path.join(__dirname, '../uploads', outputFileName);

    // Use muhammara for encryption
    try {
      muhammara.recrypt(req.file.path, outputPath, {
        userPassword: password,
        ownerPassword: password,
        userProtectionFlag: calculateProtectionFlag(typeof req.body.permissions === 'string' ? JSON.parse(req.body.permissions) : req.body.permissions)
      });
    } catch (e) {
      throw new Error('Encryption failed: ' + e.message);
    }

    const stats = await fs.stat(outputPath);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'protect-pdf',
      req.file.originalname,
      outputFileName,
      stats.size,
      req.body.storageType || 'temporary'
    );

    // Clean up original PDF
    await fs.unlink(req.file.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: 'PDF protected successfully',
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: stats.size,
      conversionTime
    });
  } catch (error) {
    console.error('Protect PDF error:', error);
    res.status(500).json({ message: 'Error protecting PDF', error: error.message });
  }
};

// Watermark PDF
exports.watermarkPdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.files || !req.files.file) {
      return res.status(400).json({ message: 'No PDF file uploaded' });
    }

    const pdfFile = req.files.file[0];
    const pdfBuffer = await fs.readFile(pdfFile.path);
    const pdfDoc = await PDFDocument.load(pdfBuffer);
    const pages = pdfDoc.getPages();

    const {
      type, // 'text' or 'image'
      text,
      color = '#000000',
      opacity = 0.5,
      size = 50,
      rotation = 0,
      imageScale = 0.5
    } = req.body;

    if (type === 'text') {
      if (!text) return res.status(400).json({ message: 'Watermark text is required' });

      const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      // Parse hex color
      const r = parseInt(color.slice(1, 3), 16) / 255;
      const g = parseInt(color.slice(3, 5), 16) / 255;
      const b = parseInt(color.slice(5, 7), 16) / 255;

      const textWidth = font.widthOfTextAtSize(text, Number(size));
      const textHeight = font.heightAtSize(Number(size));

      pages.forEach(page => {
        const { width, height } = page.getSize();
        let x, y;

        if (req.body.x !== undefined && req.body.y !== undefined) {
          x = Number(req.body.x);
          y = Number(req.body.y);
        } else {
          const position = req.body.position || 'center';
          const margin = 20;

          switch (position) {
            case 'top-left':
              x = margin;
              y = height - margin - textHeight;
              break;
            case 'top-center':
              x = (width - textWidth) / 2;
              y = height - margin - textHeight;
              break;
            case 'top-right':
              x = width - margin - textWidth;
              y = height - margin - textHeight;
              break;
            case 'middle-left':
              x = margin;
              y = (height - textHeight) / 2;
              break;
            case 'middle-right':
              x = width - margin - textWidth;
              y = (height - textHeight) / 2;
              break;
            case 'bottom-left':
              x = margin;
              y = margin;
              break;
            case 'bottom-center':
              x = (width - textWidth) / 2;
              y = margin;
              break;
            case 'bottom-right':
              x = width - margin - textWidth;
              y = margin;
              break;
            case 'center':
            default:
              x = (width - textWidth) / 2;
              y = (height - textHeight) / 2;
              break;
          }
        }

        page.drawText(text, {
          x: x,
          y: y,
          size: Number(size),
          font: font,
          color: rgb(r, g, b),
          opacity: Number(opacity),
          rotate: degrees(Number(rotation)),
        });
      });

    } else if (type === 'image') {
      if (!req.files.watermarkImage) {
        return res.status(400).json({ message: 'Watermark image is required' });
      }

      const imageFile = req.files.watermarkImage[0];
      const imageBuffer = await fs.readFile(imageFile.path);
      let image;

      if (imageFile.mimetype === 'image/png') {
        image = await pdfDoc.embedPng(imageBuffer);
      } else {
        image = await pdfDoc.embedJpg(imageBuffer);
      }

      const scaledWidth = image.width * Number(imageScale);
      const scaledHeight = image.height * Number(imageScale);

      pages.forEach(page => {
        const { width, height } = page.getSize();
        let x, y;

        if (req.body.x !== undefined && req.body.y !== undefined) {
          x = Number(req.body.x);
          y = Number(req.body.y);
        } else {
          const position = req.body.position || 'center';
          const margin = 20;

          switch (position) {
            case 'top-left':
              x = margin;
              y = height - margin - scaledHeight;
              break;
            case 'top-center':
              x = (width - scaledWidth) / 2;
              y = height - margin - scaledHeight;
              break;
            case 'top-right':
              x = width - margin - scaledWidth;
              y = height - margin - scaledHeight;
              break;
            case 'middle-left':
              x = margin;
              y = (height - scaledHeight) / 2;
              break;
            case 'middle-right':
              x = width - margin - scaledWidth;
              y = (height - scaledHeight) / 2;
              break;
            case 'bottom-left':
              x = margin;
              y = margin;
              break;
            case 'bottom-center':
              x = (width - scaledWidth) / 2;
              y = margin;
              break;
            case 'bottom-right':
              x = width - margin - scaledWidth;
              y = margin;
              break;
            case 'center':
            default:
              x = (width - scaledWidth) / 2;
              y = (height - scaledHeight) / 2;
              break;
          }
        }

        page.drawImage(image, {
          x: x,
          y: y,
          width: scaledWidth,
          height: scaledHeight,
          opacity: Number(opacity),
          rotate: degrees(Number(rotation)),
        });
      });

      // Cleanup image file
      await fs.unlink(imageFile.path);
    }

    const watermarkedBytes = await pdfDoc.save();
    const outputFileName = pdfFile.filename.replace(path.extname(pdfFile.filename), "") + "-watermarked.pdf";
    const outputPath = path.join(__dirname, '../uploads', outputFileName);

    await fs.writeFile(outputPath, watermarkedBytes);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'watermark-pdf',
      pdfFile.originalname,
      outputFileName,
      watermarkedBytes.length,
      req.body.storageType || 'temporary'
    );

    // Clean up original PDF
    await fs.unlink(pdfFile.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: 'Watermark added successfully',
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: watermarkedBytes.length,
      conversionTime
    });

  } catch (error) {
    console.error('Watermark PDF error:', error);
    res.status(500).json({ message: 'Error adding watermark', error: error.message });
  }
};

// Unlock PDF
// Unlock PDF
exports.unlockPdf = async (req, res) => {
  const startTime = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const { password } = req.body;
    if (!password) {
      return res.status(400).json({ message: 'Password is required' });
    }

    const outputFileName = req.file.filename.replace(path.extname(req.file.filename), "") + "-unlocked.pdf";
    const outputPath = path.join(__dirname, '../uploads', outputFileName);

    // Close the native writer on failures too, so bad passwords do not leak file handles.
    let writer;
    try {
      writer = muhammara.createWriter(outputPath);
      // appendPDFPagesFromPDF throws if password is wrong or file invalid
      writer.appendPDFPagesFromPDF(req.file.path, { password });
      writer.end();
      writer = null;
    } catch (e) {
      if (writer) { try { writer.end(); } catch {} }
      await fs.unlink(outputPath).catch(()=>{});
      // Check if encryption related (wrong password usually throws 'unable to append page')
      if (e.message && e.message.includes('unable to append page')) {
        return res.status(400).json({ message: 'Incorrect password' });
      }
      console.error('Muhammara unlock error:', e);
      return res.status(400).json({ message: 'Incorrect password or invalid PDF' });
    }

    const stats = await fs.stat(outputPath);

    // Track conversion
    const ip = req.ip || req.connection.remoteAddress;
    await trackConversion(
      req.user ? req.user._id : null,
      ip,
      'unlock-pdf',
      req.file.originalname,
      outputFileName,
      stats.size,
      req.body.storageType || 'temporary'
    );

    // Clean up original PDF
    await fs.unlink(req.file.path);

    const conversionTime = Date.now() - startTime;

    res.json({
      message: 'PDF unlocked successfully',
      downloadUrl: `/api/convert/download/${outputFileName}`,
      fileName: outputFileName,
      fileSize: stats.size,
      conversionTime
    });

  } catch (error) {
    console.error('Unlock PDF error:', error);
    res.status(500).json({ message: 'Error unlocking PDF', error: error.message });
  }
};

// Download file from GridFS cloud storage
exports.downloadCloudFile = async (req, res) => {
  try {
    const fileId = req.params.fileId;
    if (!require('mongoose').isValidObjectId(fileId)) return res.status(404).json({ message: 'File not found' });
    const record = await Conversion.findOne({ $or: [{ gridFsFileId: fileId }, { 'artifacts.gridFsFileId': fileId }] });
    if (!require('../utils/access').canAccess(req, record, 'cloud:' + fileId)) return res.status(404).json({ message: 'File not found or expired' });
    res.set('Cache-Control', 'private, no-store');
    await streamFromGridFS(fileId, res);
  } catch { if (!res.headersSent) res.status(404).json({ message: 'File not found or expired' }); }
};

// Render PDF pages as images (for client-side display fallback)
exports.renderPages = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'File is required' });
    }

    const uploadStats = await fs.stat(req.file.path);
    if (!uploadStats.size) {
      return res.status(400).json({ message: 'Uploaded PDF is empty' });
    }

    const pagesParam = req.body.pages || req.query.pages || '1';
    const pagesArray = pagesParam.split(',').map(p => parseInt(p.trim())).filter(p => !isNaN(p) && p > 0);

    if (pagesArray.length === 0 || pagesArray.length > 10) {
      return res.status(400).json({ message: 'Invalid pages parameter' });
    }



    const pdfPath = req.file.path;
    const uploadDir = path.dirname(pdfPath);
    const baseFilename = `rendered-${Date.now()}`;
    const ppmPath = path.join(uploadDir, `${baseFilename}.ppm`);

    const source=await PDFDocument.load(await fs.readFile(pdfPath));
    if(pagesArray.some(p=>p>source.getPageCount()))return res.status(400).json({message:'Invalid page number'});
    const renderWork=await fs.mkdtemp(path.join(require('os').tmpdir(),'pdfswift-render-'));
    try {
      const rendered=await renderPdfPages(pdfPath,pagesArray,renderWork,'png',2400);
      const pages=[];
      for(const item of rendered){const bytes=await fs.readFile(item.path);pages.push({page:item.page,dataUrl:'data:image/png;base64,'+bytes.toString('base64'),size:bytes.length});}
      return res.json({pages,success:true});
    } finally {await fs.rm(renderWork,{recursive:true,force:true});}
  } catch (error) {
    console.error('[renderPages] Error:', error);
    res.status(500).json({ message: 'Server-side rendering failed', error: error.message });
  } finally {
    // Cleanup temp files
    if (req.file?.path) {
      try {
        await fs.unlink(req.file.path);
      } catch (e) {
        // Ignore cleanup errors
      }
    }
  }
};




exports.importFlow = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({message:'Choose a PDF to open in Document Flow.'});
    const result = await runPythonJson(path.join(__dirname, '../utils/importFlowPdf.py'), [req.file.path]);
    return res.status(result.success ? 200 : 422).json(result);
  } catch (error) {
    console.warn('Document Flow import failed:',error.code || error.name, error.stderr || error.message);
    return res.status(503).json({message:'Document Flow is unavailable on this server. The server PDF processing service needs attention. Please try again later.'});
  } finally { if (req.file?.path) await fs.unlink(req.file.path).catch(()=>{}); }
};

exports.editorSource = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({message:'Choose a PDF to edit.'});
    const result = await runPythonJson(path.join(__dirname, '../utils/editorSource.py'), [req.file.path]);
    return res.json(result);
  } catch (error) {
    console.warn('PDF source inspection failed:', error.code || error.name);
    return res.status(422).json({message:'Could not read the original PDF fonts. Check that the server PDF dependencies are installed, or try another PDF.'});
  } finally {if (req.file?.path) await fs.unlink(req.file.path).catch(()=>{});}
};

const { withOutputStorage } = require('../utils/storageService');
for (const [name, type] of Object.entries({pdfToWord:'pdf-to-word',pdfToExcel:'pdf-to-excel',pdfToJpg:'pdf-to-jpg',wordToPdf:'word-to-pdf',excelToPdf:'excel-to-pdf',jpgToPdf:'jpg-to-pdf',compressPdf:'compress-pdf',mergePdf:'merge-pdf',splitPdf:'split-pdf',editPdf:'edit-pdf',protectPdf:'protect-pdf',watermarkPdf:'watermark-pdf',unlockPdf:'unlock-pdf'})) exports[name] = withOutputStorage(exports[name], type);
