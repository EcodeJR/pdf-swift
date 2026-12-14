import React,{useEffect,useRef} from 'react';
import {useConsent,loadScript} from '../services/consent';
import {useAuth} from '../context/AuthContext';
const AdBanner=({slot,format='auto',style={}})=>{
  const {user}=useAuth();const consent=useConsent();const ref=useRef(null);
  const publisher=process.env.REACT_APP_ADSENSE_PUBLISHER_ID;
  useEffect(()=>{
    let active=true;
    if(consent&&!user?.isPremium&&publisher&&ref.current)loadScript('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+publisher).then(()=>{
      if(active&&ref.current&&!ref.current.getAttribute('data-adsbygoogle-status'))(window.adsbygoogle=window.adsbygoogle||[]).push({});
    }).catch(()=>{});
    return()=>{active=false;};
  },[consent,user?.isPremium,publisher,slot]);
  if(!consent||user?.isPremium||!publisher)return null;
  return <div className="ad-container" style={style}><ins key={slot} ref={ref} className="adsbygoogle" style={{display:'block'}} data-ad-client={publisher} data-ad-slot={slot||process.env.REACT_APP_ADSENSE_HEADER_SLOT} data-ad-format={format} data-full-width-responsive="true"/></div>;
};
export default AdBanner;
