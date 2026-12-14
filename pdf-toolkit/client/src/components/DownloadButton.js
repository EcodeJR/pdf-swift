import React, {useState} from 'react';
import {toast} from 'react-toastify';
import {downloadFile} from '../services/downloads';
const DownloadButton=({url,fileName,children,...props})=>{
  const [busy,setBusy]=useState(false);
  return <button type="button" {...props} aria-busy={busy} disabled={busy || props.disabled} onClick={async()=>{
    setBusy(true);try{await downloadFile(url,fileName);}catch(error){toast.error(error.message);}finally{setBusy(false);}
  }}>{busy?'Downloading...':children}</button>;
};
export default DownloadButton;
