// Keep import geometry independent of Fabric so grouping can be regression tested.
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
