const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

// Offsets are UTF-16 offsets, matching textarea selectionStart. Never split a surrogate pair.
export const wrapFlowLines = (text, width, measure) => {
  const lines = [];
  let start = 0;
  while (start < text.length) {
    let cursor = start, breakAt = -1, end = start;
    for (const character of text.slice(start)) {
      const next = cursor + character.length;
      if (character === '\n') { end = next; break; }
      if (measure(text.slice(start, next)) > width) {
        if(cursor===start)throw new Error('The font is too large for the page margins.');
        end = breakAt > start ? breakAt : cursor; break;
      }
      end = next;
      if (/\s/.test(character)) breakAt = next;
      cursor = next;
    }
    if (end === start) throw new Error('The text cannot fit inside the page margins.');
    lines.push({ start, end, text: text.slice(start, end).replace(/\n$/, '') });
    start = end;
  }
  if (!text.length || text.endsWith('\n')) lines.push({ start:text.length, end:text.length, text:'' });
  return lines;
};

export const flowBands = page => {
  const margin = finite(page.margin, 36);
  const bottom = page.pageHeight - margin;
  const obstacles = (page.obstacles || []).map(rect => [Math.max(margin, rect[1] - 6), Math.min(bottom, rect[3] + 6)]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
  const bands=[];let y=margin;
  for (const [top,end] of obstacles) { if(top>y)bands.push([y,top]);y=Math.max(y,end); }
  if(y<bottom)bands.push([y,bottom]);
  return bands;
};

export const paginateDocument = (sourcePages, paragraphs, measure) => {
  if (!sourcePages.length || sourcePages.length > 100) throw new Error('Document Flow supports 1–100 source pages. Use the page editor for larger documents.');
  if (paragraphs.reduce((n,p)=>n+p.text.length,0)>500000) throw new Error('Document Flow supports up to 500,000 characters.');
  const pages = sourcePages.map(page=>({...page,fragments:[]}));
  const template=sourcePages[sourcePages.length-1];
  let pageIndex=0, bandIndex=0, y=null;
  const nextBand=()=>{
    bandIndex++;
    while(true){
      if(pageIndex>=200)throw new Error('Document Flow supports up to 200 output pages.');
      if(!pages[pageIndex])pages.push({pageNumber:pageIndex+1,pageWidth:template.pageWidth,pageHeight:template.pageHeight,margin:template.margin,renderScale:1,obstacles:[],fragments:[]});
      const bands=flowBands(pages[pageIndex]);
      if(bandIndex<bands.length){y=bands[bandIndex][0];return;}
      pageIndex++;bandIndex=0;
    }
  };
  bandIndex=-1;nextBand();
  for(const paragraph of paragraphs){
    const fontSize=Math.max(6,Math.min(72,finite(paragraph.fontSize,12)));
    const lineHeight=fontSize*Math.max(1.1,Math.min(2.5,finite(paragraph.lineHeight,1.4)));
    let offset=0, pending=true;
    while(pending){
      const page=pages[pageIndex], margin=finite(page.margin,36);
      const width=page.pageWidth-margin*2;
      const lines=wrapFlowLines(paragraph.text.slice(offset),width,text=>measure(text,paragraph));
      const band=flowBands(page)[bandIndex];
      let count=Math.floor((band[1]-y+.001)/lineHeight);
      if(count<1 || (count===1 && lines.length>1)){nextBand();continue;}
      count=Math.min(count,lines.length);
      if(lines.length-count===1 && count>2)count--;
      const selected=lines.slice(0,count);
      const fragmentStart=offset;
      const end=offset+selected[selected.length-1].end;
      const height=count*lineHeight;
      page.fragments.push({paragraphId:paragraph.id,start:offset,end,left:margin,top:y,width,height,lineHeight,fontSize,
        lines:selected.map((line,index)=>({...line,start:line.start+fragmentStart,end:line.end+fragmentStart,top:index*lineHeight}))});
      y+=height;
      pending=count<lines.length;
      offset=end;
      if(pending)nextBand();
    }
    y+=fontSize*.5;
  }
  while(pages.length>1 && !pages[pages.length-1].fragments.length && !pages[pages.length-1].keepPage)pages.pop();
  return pages;
};

export const flowExport = (pages, paragraphs, originalPages, metrics, measure) => {
  const sourceCount=originalPages.length;
  const byId=new Map(paragraphs.map(p=>[p.id,p]));
  const exportPages=[...originalPages.map((page,index)=>pages[index]||{...page,fragments:[]}),...pages.slice(sourceCount)];
  return {layoutMode:'flow',outputPageCount:pages.length,addedPages:pages.slice(sourceCount).map(p=>({width:p.pageWidth,height:p.pageHeight})),
    pages:exportPages.map(page=>({pageNumber:page.pageNumber,pageWidth:page.pageWidth,pageHeight:page.pageHeight,renderScale:1,
      viewportTransform:page.viewportTransform || [1,0,0,-1,0,page.pageHeight],objects:[
        ...(page.originalRegions?.length ? [{source:'pdf',type:'textbox',deleted:true,visible:false,modified:true,text:'',originalText:'body text',originalRegions:page.originalRegions}] : []),
        ...page.fragments.map(fragment=>{
          const paragraph=byId.get(fragment.paragraphId);
          const {ascent,descent}=metrics(paragraph);
          const style={fontSize:fragment.fontSize,fontWeight:paragraph.fontWeight,fontStyle:paragraph.fontStyle,fill:paragraph.fill,underline:paragraph.underline,fontFamily:paragraph.fontFamily||'Noto Sans'};
          return {type:'textbox',source:'new',modified:true,...style,left:fragment.left,top:fragment.top,width:fragment.width,height:fragment.height,
            text:paragraph.text.slice(fragment.start,fragment.end),opacity:1,
            glyphs:fragment.lines.filter(line=>line.text.trim()).map(line=>{
              const text=line.text.replace(/\s+$/,'');const remaining=fragment.width-measure(text,paragraph);
              return {text,x:paragraph.textAlign==='center'?remaining/2:paragraph.textAlign==='right'?remaining:0,
                baseline:line.top+(fragment.lineHeight-ascent-descent)/2+ascent,style};
            })};
        })
      ]}))};
};
