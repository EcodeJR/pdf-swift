// Keep import geometry independent of Fabric so grouping can be regression tested.
export const nativeTextRuns = (runs, viewport, pageNumber, sourceTransform) => {
  const [a,b,c,d,e,f]=sourceTransform;
  const determinant=a*d-b*c;
  const point=(x,y)=>{
    const px=(d*(x-e)-c*(y-f))/determinant,py=(-b*(x-e)+a*(y-f))/determinant;
    return [viewport[0]*px+viewport[2]*py+viewport[4],viewport[1]*px+viewport[3]*py+viewport[5]];
  };
  return runs.map((run,index)=>{
    const baseline=point(...run.origin),axis=point(run.origin[0]+run.direction[0],run.origin[1]+run.direction[1]);
    const angle=Math.atan2(axis[1]-baseline[1],axis[0]-baseline[0]);
    const size=run.fontSize*Math.hypot(axis[0]-baseline[0],axis[1]-baseline[1]);
    const [x0,y0,x1,y1]=run.bbox;
    const corners=[point(x0,y0),point(x1,y0),point(x0,y1),point(x1,y1)];
    const left=baseline[0]+Math.sin(angle)*size*.87914,top=baseline[1]-Math.cos(angle)*size*.87914;
    const region={left:Math.min(...corners.map(p=>p[0])),top:Math.min(...corners.map(p=>p[1])),
      width:Math.max(...corners.map(p=>p[0]))-Math.min(...corners.map(p=>p[0])),height:Math.max(...corners.map(p=>p[1]))-Math.min(...corners.map(p=>p[1]))};
    return {id:`pdf-run-${pageNumber}-${index}`,type:'i-text',source:'pdf',text:run.text,originalText:run.text,
      modified:false,left,top,originalLeft:left,originalTop:top,width:region.width,height:region.height,
      originalWidth:region.width,originalHeight:region.height,originalRegions:[region],
      fontFamily:run.fontFamily||'PDFSwiftFont0',originalPdfFontName:run.fontName,
      fontSize:size,fontWeight:run.fontWeight,fontStyle:run.fontStyle,fill:run.fill,
      lineHeight:1.16,angle:angle*180/Math.PI,scaleX:1,scaleY:1,opacity:1};
  });
};

export const groupTextItems = items => {
  const lines = [];
  for (const item of [...items].sort((a,b) => a.top-b.top || a.left-b.left)) {
    const line = Math.abs(item.angle || 0) < 1 && lines.find(l => Math.abs(l.baseline-item.baseline) < item.fontSize*.25 &&
      Math.abs((l.angle||0)-(item.angle||0)) < 1 && item.left >= l.right-item.fontSize*.25 && item.left-l.right < item.fontSize*2);
    if (line) { line.items.push(item); line.right=Math.max(line.right,item.left+item.width); line.height=Math.max(line.height,item.height); }
    else lines.push({items:[item],left:item.left,top:item.top,right:item.left+item.width,height:item.height,baseline:item.baseline,angle:item.angle});
  }
  const blocks=[];
  for (const line of lines.sort((a,b)=>a.top-b.top||a.left-b.left)) {
    const first=line.items[0];
    const block=[...blocks].reverse().find(b=>{
      const prev=b.lines[b.lines.length-1];
      return Math.abs(line.angle||0)<1 && Math.abs(line.left-b.left)<first.fontSize*.8 &&
        line.baseline-prev.baseline>first.fontSize*.8 && line.baseline-prev.baseline<first.fontSize*1.8 &&
        Math.abs(first.fontSize-b.fontSize)<first.fontSize*.1 && first.fontWeight===b.fontWeight;
    });
    if(block)block.lines.push(line);
    else blocks.push({...first,left:line.left,lines:[line]});
  }
  return blocks.map(block=>{
    let text='';let charIndex=0;const styles={0:{}};const regions=[];
    for(const line of block.lines) {
      for(const item of line.items) {
        if(text && !/\s$/.test(text) && !/^\s/.test(item.text)){text+=' ';charIndex++;}
        for(const character of Array.from(item.text)) {styles[0][charIndex++]={fontSize:item.fontSize,fontWeight:item.fontWeight,fontStyle:item.fontStyle,fill:item.fill,fontFamily:item.fontFamily};text+=character;}
        regions.push(...(item.originalRegions || [{left:item.left,top:item.top,width:item.width,height:item.height}]));
      }
    }
    const right=Math.max(...block.lines.map(l=>l.right));
    const bottom=Math.max(...regions.map(r=>r.top+r.height));
    return {...block,lines:undefined,type:'textbox',text,originalText:text,styles,originalRegions:regions,
      width:right-block.left,height:bottom-block.top,originalLeft:block.left,originalTop:block.top,
      originalWidth:right-block.left,originalHeight:bottom-block.top,
      lineHeight:block.lines.length>1 ? (block.lines[1].baseline-block.lines[0].baseline)/(block.fontSize*1.13) : 1.16};
  });
};

// Fabric 6 supplies visual lines and character bounds after wrapping. Export those
// positions, rather than running a second, different wrapping algorithm on the server.
export const textGlyphs = object => {
  let top=0;const glyphs=[];
  (object._textLines || []).forEach((line,lineIndex)=>{
    const height=object.getHeightOfLine(lineIndex);
    const baseline=top+height/object.lineHeight*(1-object._fontSizeFraction);
    const left=object._getLineLeftOffset(lineIndex);
    line.forEach((text,index)=>{
      const box=object.__charBounds[lineIndex][index];
      const style=object.getCompleteStyleDeclaration(lineIndex,index);
      glyphs.push({text,x:left+box.left,baseline:baseline+(style.deltaY||0),width:box.width,
        style:Object.fromEntries(['fontSize','fontFamily','fontWeight','fontStyle','fill','underline'].map(key=>[key,style[key]]))});
    });
    top+=height;
  });
  return glyphs;
};
