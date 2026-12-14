const open = () => new Promise((resolve,reject)=>{
  const request=indexedDB.open('pdfswift-editor',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('drafts',{keyPath:'key'});
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
});
const transact=async(mode,action)=>{
  const db=await open();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts',mode);const request=action(tx.objectStore('drafts'));
    tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
};
// Device storage is shared by browser tabs; keep account drafts out of other accounts' recovery lists.
const owner=()=>{
  try { return JSON.parse(atob(localStorage.getItem('token').split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).userId || 'guest'; }
  catch { return 'guest'; }
};
export const draftKey=async file=>`${owner()}:`+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('');
export const saveDraft=draft=>transact('readwrite',store=>store.put({...draft,updatedAt:Date.now()}));
export const deleteDraft=key=>transact('readwrite',store=>store.delete(key));
export const loadDraft=async key=>{
  const draft=await transact('readonly',store=>store.get(key));
  if(draft && Date.now()-draft.updatedAt>86400000){await deleteDraft(key);return null;}
  return draft;
};
export const latestDraft=async()=>{
  const drafts=await transact('readonly',store=>store.getAll());
  for(const d of drafts)if(Date.now()-d.updatedAt>86400000)await deleteDraft(d.key);
  return drafts.filter(d=>d.key.startsWith(`${owner()}:`) && Date.now()-d.updatedAt<=86400000).sort((a,b)=>b.updatedAt-a.updatedAt)[0]||null;
};
