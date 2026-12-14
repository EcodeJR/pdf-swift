const fs=require('fs');
const path=require('path');
const publicDir=path.resolve(__dirname,'../public');
const copy=(source,worker,subdir='')=>{
  fs.copyFileSync(path.join(source,'build/pdf.worker.min.mjs'),path.join(publicDir,worker));
  const assets=path.join(publicDir,'pdfjs-assets',subdir);fs.mkdirSync(assets,{recursive:true});
  for(const name of ['cmaps','standard_fonts','wasm'])fs.cpSync(path.join(source,name),path.join(assets,name),{recursive:true});
};
copy(path.dirname(require.resolve('pdfjs-dist/package.json')),'pdf.worker.min.mjs');
// react-pdf can depend on a different PDF.js version than the canvas editor.
copy(path.dirname(require.resolve('pdfjs-dist/package.json',{paths:[path.dirname(require.resolve('react-pdf/package.json'))]})), 'pdf.preview.worker.min.mjs','preview');
console.log('Copied version-matched PDF.js worker and local rendering assets');
