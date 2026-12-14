const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs').promises;
const os = require('os');
const path = require('path');
const execute = promisify(execFile);
const run = (command, args, options = {}) => execute(command, args, {
  timeout: 180000, maxBuffer: 8 * 1024 * 1024, windowsHide: true, ...options,
});
const popplerPath = () => {
  const configured = (process.env.POPPLER_PATH || 'pdftoppm').replace(/^"|"$/g, '');
  try { if (require('fs').statSync(configured).isDirectory()) return path.join(configured, process.platform === 'win32' ? 'pdftoppm.exe' : 'pdftoppm'); } catch {}
  return configured;
};
const convertOffice = async (input, outDir, format, extraArgs = []) => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'pdfswift-office-'));
  try {
    return await run(process.env.LIBREOFFICE_PATH || (process.platform === 'win32'
      ? 'C:\\Program Files\\LibreOffice\\program\\soffice.exe' : 'soffice'),
    [`-env:UserInstallation=${require('url').pathToFileURL(profile).href}`, '--headless', ...extraArgs,
      '--convert-to', format, '--outdir', outDir, input]);
  } finally { await fs.rm(profile, { recursive: true, force: true }); }
};
module.exports = { run, popplerPath, convertOffice };
