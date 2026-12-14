import {useEffect,useState} from 'react';
export const hasConsent=()=>localStorage.getItem('cookieConsent')==='accepted';
export const useConsent=()=>{
  const [accepted,setAccepted]=useState(hasConsent);
  useEffect(()=>{const sync=()=>setAccepted(hasConsent());window.addEventListener('consentchange',sync);window.addEventListener('storage',sync);return()=>{window.removeEventListener('consentchange',sync);window.removeEventListener('storage',sync);};},[]);
  return accepted;
};
const scripts=new Map();
export const loadScript=src=>{
  if(!scripts.has(src))scripts.set(src,new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=src;script.async=true;script.onload=resolve;script.onerror=()=>{scripts.delete(src);reject(new Error('Optional service unavailable'));};document.head.appendChild(script);}));
  return scripts.get(src);
};
