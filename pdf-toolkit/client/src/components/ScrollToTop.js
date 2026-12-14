import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { toolCatalog } from '../lib/toolCatalog';

export default function ScrollToTop() {
  const {pathname,hash} = useLocation();
  const previous = useRef(pathname);
  useEffect(()=>{
    const name=toolCatalog.find(tool=>tool.path===pathname)?.name || ({'/':'PDF tools for your everyday documents','/my-files':'My files','/settings':'Settings','/dashboard':'Dashboard','/login':'Sign in','/register':'Create account','/pricing':'Pricing','/contact':'Contact','/about-us':'About us','/forgot-password':'Reset password','/reset-password':'Set new password','/privacy-policy':'Privacy policy','/terms-of-service':'Terms of service','/cookie-policy':'Cookie policy','/success':'Payment status'}[pathname]) || 'Page not found';
    document.title=`${name} | PDF Swift`;
    const frame=requestAnimationFrame(()=>{
      let target=null;
      try {target=hash?document.getElementById(decodeURIComponent(hash.slice(1))):null;} catch {}
      if(target)target.scrollIntoView();else window.scrollTo({top:0,left:0,behavior:'instant'});
      if(previous.current!==pathname){document.getElementById('main-content')?.focus({preventScroll:true});previous.current=pathname;}
    });
    return()=>cancelAnimationFrame(frame);
  },[pathname,hash]);
  return null;
}
