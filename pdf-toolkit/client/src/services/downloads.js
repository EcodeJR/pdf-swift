import api from './api';
export const fetchDownload = async (url, filename = '') => {
  const base = new URL(api.defaults.baseURL, window.location.origin);
  const target = new URL(url, base.origin);
  if (target.origin !== base.origin || !target.pathname.startsWith(`${base.pathname.replace(/\/$/,'')}/convert/download/`)) throw new Error('Invalid download link');
  const response = await api.get(target.href, { responseType:'arraybuffer' });
  const bytes = new Uint8Array(response.data);
  const ext = filename.split('.').pop().toLowerCase();
  const starts = values => values.every((n,i)=>bytes[i]===n);
  const valid = ext==='pdf' ? starts([37,80,68,70,45]) : ['docx','xlsx','zip'].includes(ext) ? starts([80,75]) : ['jpg','jpeg'].includes(ext) ? starts([255,216,255]) : ext==='png' ? starts([137,80,78,71]) : bytes.length>0;
  if(!valid) throw new Error('The server did not return the expected file. Please retry.');
  return new Blob([response.data],{type:response.headers['content-type'] || 'application/octet-stream'});
};
export const downloadFile = async (url, filename) => {
  const blob=await fetchDownload(url,filename);
  const objectUrl=URL.createObjectURL(blob);const link=document.createElement('a');
  link.href=objectUrl;link.download=filename||'document';document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
};
