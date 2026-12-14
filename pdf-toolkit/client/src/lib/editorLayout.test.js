/** @jest-environment node */
import {groupTextItems,textGlyphs,nativeTextRuns} from './editorLayout';
const run=(text,left,top,extra={})=>({text,left,top,baseline:top+10,width:text.length*6,height:12,fontSize:12,fontWeight:'normal',fontStyle:'normal',fontFamily:'Noto Sans',...extra});

test('native runs keep independent fonts, colors and source regions at the PDF baseline',()=>{
  const source={text:'Red italic',origin:[40,100],bbox:[40,88,110,103],direction:[1,0],fontSize:12,fontFamily:'PDFSwiftFont7',fontStyle:'italic',fontWeight:'normal',fill:'#ff0000'};
  const items=nativeTextRuns([source,{...source,text:'Bold',origin:[120,100],fontFamily:'PDFSwiftFont8',fontWeight:'bold'}],[1.5,0,0,-1.5,0,1200],1,[1,0,0,-1,0,800]);
  expect(items).toHaveLength(2);expect(items[0].type).toBe('i-text');
  expect(items[0]).toMatchObject({fontFamily:'PDFSwiftFont7',fontStyle:'italic',fill:'#ff0000',fontSize:18,left:60});
  expect(items[0].top+items[0].fontSize*.87914).toBeCloseTo(150);
  expect(items[0].originalRegions[0]).toEqual({left:60,top:132,width:105,height:22.5});
  expect(items[1].fontFamily).toBe('PDFSwiftFont8');
});
test('separate columns never become one paragraph',()=>{
  const blocks=groupTextItems([run('Left first',0,0),run('Right first',300,0),run('Left second',0,16),run('Right second',300,16)]);
  expect(blocks).toHaveLength(2);
  expect(blocks.map(b=>b.text)).toEqual(['Left first Left second','Right first Right second']);
});
test('inline emphasis stays in the same editable paragraph with its style',()=>{
  const [block]=groupTextItems([run('Hello',0,0),run('world',34,0,{fontWeight:'bold'})]);
  expect(block.text).toBe('Hello world');
  expect(block.styles[0][6].fontWeight).toBe('bold');
  expect(block.originalRegions).toHaveLength(2);
});
test('headings and distant paragraphs stay separate',()=>{
  expect(groupTextItems([run('Heading',0,0,{fontSize:20,fontWeight:'bold'}),run('Body',0,40),run('Next paragraph',0,100)])).toHaveLength(3);
});
test('export uses measured visual lines and preserves rich formatting',()=>{
  const glyphs=textGlyphs({_textLines:[['A'],['B']],lineHeight:1.2,_fontSizeFraction:.2,
    getHeightOfLine:()=>24,_getLineLeftOffset:i=>i*5,
    __charBounds:[[{left:0,width:10}],[{left:0,width:12}]],getCompleteStyleDeclaration:i=>({fontSize:16,fontWeight:i?'bold':'normal',fill:'#000000'})});
  expect(glyphs.map(g=>[g.text,g.x,g.baseline])).toEqual([['A',0,16],['B',5,40]]);
  expect(glyphs[1].style.fontWeight).toBe('bold');
});
