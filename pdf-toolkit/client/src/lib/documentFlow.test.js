/** @jest-environment node */
import {wrapFlowLines,paginateDocument,flowExport} from './documentFlow';
const page=(extra={})=>({pageNumber:1,pageWidth:140,pageHeight:100,margin:10,renderScale:1,obstacles:[],...extra});
const paragraph=(text,id='p')=>({id,text,fontSize:10,lineHeight:1.4,fontWeight:'normal',fontStyle:'normal',fill:'#000000'});
const measure=text=>Array.from(text).length*6;

test('growing paragraphs pushes later paragraphs onto additional pages and deletion pulls them back',()=>{
  const source=[page()];const long='alpha beta gamma delta '.repeat(20);
  const grown=paginateDocument(source,[paragraph(long),paragraph('LAST PARAGRAPH','last')],measure);
  expect(grown.length).toBeGreaterThan(2);
  expect(grown.flatMap(p=>p.fragments).filter(f=>f.paragraphId==='p').map(f=>long.slice(f.start,f.end)).join('')).toBe(long);
  expect(grown[grown.length-1].fragments.some(f=>f.paragraphId==='last')).toBe(true);
  const shrunk=paginateDocument(source,[paragraph('short'),paragraph('LAST','last')],measure);
  expect(shrunk).toHaveLength(1);
});
test('flow stays within margins and skips anchored artwork',()=>{
  const pages=paginateDocument([page({obstacles:[[10,35,130,65]]})],[paragraph('word '.repeat(40))],measure);
  for(const p of pages)for(const f of p.fragments){
    expect(f.left).toBe(10);expect(f.top).toBeGreaterThanOrEqual(10);
    expect(f.top+f.height).toBeLessThanOrEqual(p.pageHeight-10+.01);
    if(p.pageNumber===1)expect(f.top+f.height<=29 || f.top>=71).toBe(true);
  }
});
test('line breaks and Unicode boundaries are preserved without truncation',()=>{
  const text='Hello 😀 world\n\nEnd\n';const lines=wrapFlowLines(text,50,measure);
  expect(lines.map(line=>text.slice(line.start,line.end)).join('')).toBe(text);
  for(const line of lines)expect(line.text).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
  expect(lines[lines.length-1].text).toBe('');
  expect(()=>wrapFlowLines('W',1,measure)).toThrow('font');
});
test('different page sizes rewrap text and added pages use the last source size',()=>{
  const source=[page(),page({pageNumber:2,pageWidth:100})];
  const pages=paginateDocument(source,[paragraph('wrap me '.repeat(50))],measure);
  expect(pages[2].pageWidth).toBe(100);
  expect(pages[2].fragments[0].width).toBe(80);
});
test('export separates native removal from reflowed text and describes added pages',()=>{
  const source=[page({originalRegions:[{left:10,top:10,width:80,height:14}]})];
  const paragraphs=[paragraph('replacement '.repeat(50))];const pages=paginateDocument(source,paragraphs,measure);
  const data=flowExport(pages,paragraphs,source,()=>({ascent:8,descent:2}),measure);
  expect(data.layoutMode).toBe('flow');expect(data.addedPages).toHaveLength(pages.length-1);
  expect(data.pages[0].objects[0]).toMatchObject({source:'pdf',deleted:true});
  expect(data.pages[1].objects.every(o=>o.source==='new')).toBe(true);
  expect(data.pages.flatMap(p=>p.objects).filter(o=>o.source==='new').every(o=>o.glyphs.length>0)).toBe(true);
});
test('empty trailing body-only source pages disappear while anchored pages are retained',()=>{
  const original=[page(),page({pageNumber:2})];const paragraphs=[paragraph('Short')];
  const pages=paginateDocument(original,paragraphs,measure);
  expect(pages).toHaveLength(1);
  const exported=flowExport(pages,paragraphs,original,()=>({ascent:8,descent:2}),measure);
  expect(exported.outputPageCount).toBe(1);expect(exported.pages).toHaveLength(2);
  expect(paginateDocument([page(),page({pageNumber:2,keepPage:true})],paragraphs,measure)).toHaveLength(2);
});
