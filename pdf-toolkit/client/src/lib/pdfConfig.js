const root=process.env.PUBLIC_URL || '';
export const pdfWorkerUrl=`${root}/pdf.worker.min.mjs`;
export const previewWorkerUrl=`${root}/pdf.preview.worker.min.mjs`;
export const previewOptions={
  cMapUrl:`${root}/pdfjs-assets/preview/cmaps/`,cMapPacked:true,
  standardFontDataUrl:`${root}/pdfjs-assets/preview/standard_fonts/`,
  wasmUrl:`${root}/pdfjs-assets/preview/wasm/`,
};
export const pdfOptions={
  cMapUrl:`${root}/pdfjs-assets/cmaps/`,cMapPacked:true,
  standardFontDataUrl:`${root}/pdfjs-assets/standard_fonts/`,
  wasmUrl:`${root}/pdfjs-assets/wasm/`,
};
