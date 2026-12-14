import Modal from './Modal';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import api from '../services/api';
import {draftKey,loadDraft,saveDraft,deleteDraft} from '../services/editorDrafts';
import {paginateDocument,flowExport} from '../lib/documentFlow';
import {installSourceFonts,installStandardAliases} from '../lib/editorFonts';

const styleFor = paragraph => ({fontFamily:paragraph.fontFamily||'Noto Sans',fontSize:paragraph.fontSize,fontWeight:paragraph.fontWeight,
  fontStyle:paragraph.fontStyle,color:paragraph.fill,lineHeight:`${paragraph.fontSize*paragraph.lineHeight}px`,
  textDecoration:paragraph.underline?'underline':'none',textAlign:paragraph.textAlign});
const fontFor = paragraph => `${paragraph.fontStyle||'normal'} ${paragraph.fontWeight||'normal'} ${paragraph.fontSize}px "${paragraph.fontFamily||'Noto Sans'}"`;

export default function FlowPdfEditor({file,onSave,onCancel}) {
  const [model,setModel]=useState(null),[paragraphs,setParagraphs]=useState([]),[selected,setSelected]=useState(null);
  const [error,setError]=useState(''),[status,setStatus]=useState('Preparing Document Flow…'),[saving,setSaving]=useState(false),[revision,setRevision]=useState(0);
  const latest=useRef({paragraphs:[],dirty:false}),key=useRef(null),timer=useRef(null),fields=useRef(new Map()),caret=useRef(null),selection=useRef(null);
  const history=useRef({entries:[],index:0,at:0}),measurement=useRef(null),metricCache=useRef(new Map());
  if(!measurement.current)measurement.current=document.createElement('canvas').getContext('2d');
  const measure=(text,paragraph)=>{const context=measurement.current;context.font=fontFor(paragraph);return context.measureText(text).width;};
  const metrics=paragraph=>{
    const font=fontFor(paragraph);
    if(!metricCache.current.has(font)){
      const context=measurement.current;context.font=font;const m=context.measureText('Mg');
      metricCache.current.set(font,{ascent:m.fontBoundingBoxAscent??paragraph.fontSize*.8,descent:m.fontBoundingBoxDescent??paragraph.fontSize*.2});
    }
    return metricCache.current.get(font);
  };
  const layout=useMemo(()=>{
    if(!model)return {pages:[],error:''};
    try{return {pages:paginateDocument(model.pages,paragraphs,measure),error:''};}
    catch(error){return {pages:[],error:error.message};}
    // Measurement uses the same loaded, bundled font throughout the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[model,paragraphs]);

  useEffect(()=>{
    let active=true;const controller=new AbortController();let releaseFonts=()=>{},releaseAliases=()=>{};
    (async()=>{
      try{
        key.current=await draftKey(file).then(value=>value+':flow').catch(()=>null);
        const recovered=key.current?await loadDraft(key.current).catch(()=>null):null;
        const form=new FormData();form.append('file',file);
        const {data}=await api.post('/convert/flow-import',form,{headers:{'Content-Type':'multipart/form-data'},signal:controller.signal,timeout:180000});
        if(!Array.isArray(data?.pages)||!Array.isArray(data?.paragraphs)||!data.paragraphs.length||!data.fonts||data.paragraphs.some(p=>!p.fontFamily))throw new Error('Document Flow is unavailable on this server. Please try again later.');
        releaseFonts=await installSourceFonts(data.fonts);releaseAliases=await installStandardAliases(data.fonts);
        if(data.paragraphs.some(p=>data.fonts?.[p.fontFamily]?.available===false))throw new Error('The original font could not be loaded for editing. Try the page editor to preserve this document.');
        if(!active){releaseFonts();releaseAliases();return;}
        const initial=recovered?.mode==='flow'?recovered.paragraphs:data.paragraphs;
        latest.current={paragraphs:initial,dirty:Boolean(recovered)};
        history.current={entries:[initial],index:0,at:0};
        setParagraphs(initial);setModel(data);setSelected(initial[0]?.id);setStatus(recovered?'Recovered your Document Flow draft':key.current?'Ready':'Ready. Device drafts are unavailable; download your edits before leaving.');
      }catch(error){if(active){setError(error.response?.data?.message||(error.code==='ECONNABORTED'?'Document Flow preparation timed out. Try a smaller PDF.':error.message||'Could not prepare Document Flow. Please try the page editor.'));setStatus('');}}
    })();
    const beforeUnload=event=>{if(latest.current.dirty){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',beforeUnload);
    return()=>{
      active=false;controller.abort();window.removeEventListener('beforeunload',beforeUnload);
      if(timer.current && key.current && latest.current.dirty)saveDraft({key:key.current,file,mode:'flow',paragraphs:latest.current.paragraphs}).catch(()=>{});
      clearTimeout(timer.current);
      releaseFonts();releaseAliases();
    };
  },[file]);

  const persist=async()=>{
    if(!key.current)throw new Error('Device drafts are unavailable');
    await saveDraft({key:key.current,file,mode:'flow',paragraphs:latest.current.paragraphs});
  };
  const update=(next,position,group=false)=>{
    const h=history.current,now=Date.now();
    if(group && h.index>0 && h.index===h.entries.length-1 && now-h.at<500)h.entries[h.index]=next;
    else {h.entries=h.entries.slice(0,h.index+1);h.entries.push(next);if(h.entries.length>50)h.entries.shift();h.index=h.entries.length-1;}
    h.at=group?now:0;
    latest.current={paragraphs:next,dirty:true};caret.current=position;setParagraphs(next);setRevision(value=>value+1);setError('');
    clearTimeout(timer.current);setStatus('Saving draft…');
    timer.current=setTimeout(()=>{timer.current=null;persist().then(()=>setStatus('Draft saved on this device for 24 hours')).catch(()=>setStatus('Draft could not be saved. Download before leaving.'));},400);
  };
  const undo=direction=>{
    const h=history.current,nextIndex=h.index+direction;
    if(nextIndex<0||nextIndex>=h.entries.length)return;
    h.index=nextIndex;h.at=0;
    const next=h.entries[nextIndex];latest.current={paragraphs:next,dirty:true};setParagraphs(next);setRevision(value=>value+1);
    const position=selection.current;
    if(position && next.some(p=>p.id===position.id))caret.current=position;
    clearTimeout(timer.current);timer.current=setTimeout(()=>{timer.current=null;persist().then(()=>setStatus('Draft saved on this device for 24 hours')).catch(()=>setStatus('Draft could not be saved'));},400);
  };
  useLayoutEffect(()=>{
    const position=caret.current;if(!position||!layout.pages.length)return;
    const all=layout.pages.flatMap(page=>page.fragments).filter(fragment=>fragment.paragraphId===position.id);
    const paragraph=paragraphs.find(p=>p.id===position.id);if(!paragraph)return;
    const offset=Math.min(position.start,paragraph.text.length);
    const fragment=all.find(f=>offset>=f.start && offset<f.end)||all[all.length-1];
    const field=fragment&&fields.current.get(`${fragment.paragraphId}:${fragment.start}`);
    if(field){
      const moved=document.activeElement!==field;field.focus({preventScroll:true});
      field.setSelectionRange(Math.max(0,offset-fragment.start),Math.max(0,Math.min(position.end??offset,fragment.end)-fragment.start));
      if(moved)field.scrollIntoView({block:'nearest'});
    }
    caret.current=null;
  },[layout,paragraphs,revision]);

  const replaceFragment=(paragraph,fragment,event)=>{
    const field=event.target;
    const text=paragraph.text.slice(0,fragment.start)+field.value+paragraph.text.slice(fragment.end);
    update(paragraphs.map(p=>p.id===paragraph.id?{...p,text}:p),{id:paragraph.id,start:fragment.start+field.selectionStart,end:fragment.start+field.selectionEnd},true);
  };
  const remember=(paragraph,fragment,field)=>{selection.current={id:paragraph.id,start:fragment.start+field.selectionStart,end:fragment.start+field.selectionEnd};};
  const format=change=>{
    const id=selected||paragraphs[0]?.id;
    update(paragraphs.map(p=>p.id===id?{...p,...change}:p),selection.current);
  };
  const keyDown=(event,paragraph,fragment)=>{
    const field=event.target;const start=fragment.start+field.selectionStart,end=fragment.start+field.selectionEnd;
    const index=paragraphs.findIndex(p=>p.id===paragraph.id);
    if(event.isComposing)return;
    if(event.key==='Enter' && !event.shiftKey){
      event.preventDefault();const id=`paragraph-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      update([...paragraphs.slice(0,index),{...paragraph,text:paragraph.text.slice(0,start)},{...paragraph,id,text:paragraph.text.slice(end)},...paragraphs.slice(index+1)],{id,start:0});
    }else if(event.key==='Backspace' && start===end && start===0 && index>0){
      event.preventDefault();const previous=paragraphs[index-1];
      update([...paragraphs.slice(0,index-1),{...previous,text:previous.text+paragraph.text},...paragraphs.slice(index+1)],{id:previous.id,start:previous.text.length});
    }else if(event.key==='Delete' && start===end && end===paragraph.text.length && index<paragraphs.length-1){
      event.preventDefault();update([...paragraphs.slice(0,index),{...paragraph,text:paragraph.text+paragraphs[index+1].text},...paragraphs.slice(index+2)],{id:paragraph.id,start});
    }else if(event.key==='Backspace' && field.selectionStart===0 && start===end && start>0){
      event.preventDefault();const length=Array.from(paragraph.text.slice(0,start)).pop().length;
      update(paragraphs.map(p=>p.id===paragraph.id?{...p,text:p.text.slice(0,start-length)+p.text.slice(start)}:p),{id:paragraph.id,start:start-length},true);
    }else if(event.key==='Delete' && field.selectionEnd===field.value.length && start===end && end<paragraph.text.length){
      event.preventDefault();const length=Array.from(paragraph.text.slice(end))[0].length;
      update(paragraphs.map(p=>p.id===paragraph.id?{...p,text:p.text.slice(0,end)+p.text.slice(end+length)}:p),{id:paragraph.id,start},true);
    }else if(['ArrowRight','ArrowDown'].includes(event.key) && field.selectionStart===field.value.length && start===end && end<paragraph.text.length){
      event.preventDefault();caret.current={id:paragraph.id,start:end+Array.from(paragraph.text.slice(end))[0].length};setRevision(value=>value+1);
    }else if(['ArrowLeft','ArrowUp'].includes(event.key) && field.selectionStart===0 && start===end && start>0){
      event.preventDefault();caret.current={id:paragraph.id,start:start-Array.from(paragraph.text.slice(0,start)).pop().length};setRevision(value=>value+1);
    }
  };
  const save=async()=>{
    if(saving||!model||layout.error)return;
    setSaving(true);setError('');clearTimeout(timer.current);timer.current=null;
    try{
      await persist().catch(()=>{});
      await onSave(latest.current.dirty?flowExport(layout.pages,paragraphs,model.pages,metrics,measure):{pages:[]});
      latest.current.dirty=false;await deleteDraft(key.current).catch(()=>{});
    }catch(error){setError(error.message||'Could not save the document. Your draft is retained.');}
    finally{setSaving(false);}
  };
  const active=paragraphs.find(p=>p.id===selected)||paragraphs[0];
  return <Modal label="Document Flow editor" onClose={onCancel} busy={saving} className="flow-editor flex flex-col bg-slate-100" onKeyDown={event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();save();}
    if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){event.preventDefault();undo(event.shiftKey||event.key.toLowerCase()==='y'?1:-1);}
    if((event.ctrlKey||event.metaKey)&&active&&['b','i','u'].includes(event.key.toLowerCase())){
      event.preventDefault();const property={b:'fontWeight',i:'fontStyle',u:'underline'}[event.key.toLowerCase()];
      const on={fontWeight:'bold',fontStyle:'italic',underline:true}[property];
      format({[property]:active[property]===on?(property==='underline'?false:'normal'):on});
    }
  }}>
    <header className="bg-white border-b p-4 flex flex-wrap items-center gap-3">
      <h2 className="font-semibold">Document Flow</h2>
      <span data-testid="flow-page-count" className="text-sm">Output pages: {layout.pages.length}</span>
      <button disabled={history.current.index===0||saving} onClick={()=>undo(-1)} className="border rounded px-3 py-1 disabled:opacity-40">Undo</button>
      <button disabled={history.current.index>=history.current.entries.length-1||saving} onClick={()=>undo(1)} className="border rounded px-3 py-1 disabled:opacity-40">Redo</button>
      <button disabled={!model||saving||Boolean(layout.error)} onClick={save} className="bg-blue-600 text-white rounded px-4 py-2 disabled:opacity-40">{saving?'Saving…':'Save & Download'}</button>
      <button disabled={saving} onClick={async()=>{clearTimeout(timer.current);timer.current=null;if(latest.current.dirty)await persist().catch(()=>{});onCancel();}} className="border rounded px-3 py-2">Close</button>
    </header>
    <div className="flex-1 min-h-0 flex flex-col md:flex-row">
      <aside className="flow-sidebar bg-white p-4 border-r md:w-64 shrink-0 overflow-auto space-y-3">
        <p className="text-sm">Type directly on a page. Body paragraphs continue onto later pages as they grow. Enter starts a paragraph; Shift+Enter inserts a line break.</p>
        <p className="text-xs text-slate-600">Headers, footers and artwork stay fixed. Text inherits its original font, size and color. Use the page editor for mixed formatting and positioned layouts.</p>
        {active&&<fieldset disabled={saving} className="space-y-3">
          <legend className="font-medium mb-2">Paragraph formatting</legend>
          <label className="block text-sm">Font size <input aria-label="Paragraph font size" type="number" min="6" max="72" value={active.fontSize} onChange={event=>format({fontSize:Math.max(6,Math.min(72,Number(event.target.value)||12))})} className="border rounded w-20 p-1"/></label>
          <div className="flex gap-2">{[['Bold','fontWeight','bold','normal'],['Italic','fontStyle','italic','normal'],['Underline','underline',true,false]].map(([label,property,on,off])=><button key={label} aria-pressed={active[property]===on} onMouseDown={event=>event.preventDefault()} onClick={()=>format({[property]:active[property]===on?off:on})} className="border rounded p-1 text-sm">{label}</button>)}</div>
          <label className="block text-sm">Alignment <select aria-label="Paragraph alignment" value={active.textAlign} onChange={event=>format({textAlign:event.target.value})} className="border rounded p-1"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
          <label className="block text-sm">Text color <input aria-label="Paragraph text color" type="color" value={active.fill} onChange={event=>format({fill:event.target.value})}/></label>
          <details><summary className="text-sm cursor-pointer">Edit whole paragraph</summary><textarea aria-label="Whole paragraph text" value={active.text} onChange={event=>update(paragraphs.map(p=>p.id===active.id?{...p,text:event.target.value}:p),null,false)} className="border rounded p-2 w-full mt-2 h-40 text-sm"/></details>
        </fieldset>}
        <p role="status" className="text-xs">{status}</p>
        {(error||layout.error)&&<p role="alert" className="text-sm text-red-700">{error||layout.error}</p>}
      </aside>
      <main className="flow-pages flex-1 min-h-0 min-w-0 overflow-auto p-6" aria-label="Document pages">
        {layout.pages.map(page=><section key={page.pageNumber} data-flow-page={page.pageNumber} aria-label={`Page ${page.pageNumber}`} style={{width:page.pageWidth,height:page.pageHeight,position:'relative',backgroundColor:'white',backgroundImage:page.backgroundDataUrl?`url(${page.backgroundDataUrl})`:undefined,backgroundSize:'100% 100%',margin:'0 auto 24px',boxShadow:'0 2px 10px #0002'}}>
          {page.fragments.map(fragment=>{
            const paragraph=paragraphs.find(p=>p.id===fragment.paragraphId);const id=`${paragraph.id}:${fragment.start}`;
            return <textarea key={id} ref={field=>{if(field)fields.current.set(id,field);else fields.current.delete(id);}} aria-label={`Paragraph on page ${page.pageNumber}`} data-paragraph-id={paragraph.id} value={paragraph.text.slice(fragment.start,fragment.end)} readOnly={saving} spellCheck
              onFocus={()=>setSelected(paragraph.id)} onSelect={event=>remember(paragraph,fragment,event.target)} onKeyDown={event=>keyDown(event,paragraph,fragment)} onChange={event=>replaceFragment(paragraph,fragment,event)}
              style={{...styleFor(paragraph),position:'absolute',left:fragment.left,top:fragment.top,width:fragment.width,height:fragment.height,resize:'none',border:0,padding:0,margin:0,outline:'none',overflow:'hidden',background:'transparent',whiteSpace:'pre-wrap',overflowWrap:'break-word',boxSizing:'content-box',borderRadius:0}}/>;
          })}
        </section>)}
      </main>
    </div>
  </Modal>;
}
