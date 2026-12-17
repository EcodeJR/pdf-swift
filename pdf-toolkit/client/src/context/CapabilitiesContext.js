import React,{createContext,useContext,useEffect,useState} from 'react';
import api from '../services/api';
const defaults={free:{maxFileBytes:10485760,maxFiles:10,conversionsPerHour:5,retentionDays:30},premium:{maxFileBytes:52428800,maxFiles:20,conversionsPerHour:null,retentionDays:30},temporaryMinutes:60};
const Context=createContext(defaults);
export const useCapabilities=()=>useContext(Context);
export const CapabilitiesProvider=({children})=>{
  const [value,setValue]=useState(defaults);
  useEffect(()=>{let active=true;const refresh=()=>api.get('/capabilities').then(({data})=>{if(active&&data.free&&data.premium)setValue(data);}).catch(()=>{});refresh();const timer=setInterval(refresh,60000);const onFocus=()=>refresh();window.addEventListener('focus',onFocus);return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',onFocus);};},[]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
};
