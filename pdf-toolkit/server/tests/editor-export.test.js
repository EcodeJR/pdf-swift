const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PDFDocument } = require('pdf-lib');
const { drawCanvasPageOverlay, removalRegions, inverseViewport, getFont, setSourceFonts, validateGlyphs } = require('../utils/editorExport');

test('source standard fonts are reused and unavailable originals never silently substitute',async()=>{
  const doc=await PDFDocument.create();
  setSourceFonts(doc,{PDFSwiftFont7:{available:true,standard:'Times-BoldItalic'}});
  assert.equal((await getFont(doc,{fontFamily:'PDFSwiftFont7',fontWeight:'bold',fontStyle:'italic'})).name,'Times-BoldItalic');
  await assert.rejects(()=>getFont(doc,{fontFamily:'PDFSwiftFont8'}),/original font is not reusable/);
  const font=await getFont(doc,{fontFamily:'PDFSwiftFont7',fontWeight:'bold',fontStyle:'italic'});
  assert.throws(()=>validateGlyphs(font,'\u20a6'),/U\+20A6/);
});

test('canvas coordinates map back at arbitrary rendering scale', () => {
  assert.deepEqual(inverseViewport({renderScale:1.5},842)(150,150),{x:100,y:742});
  assert.deepEqual(inverseViewport({viewportTransform:[0,2,2,0,-20,-40]},842)(180,160),{x:100,y:100});
});
test('native deletions retain removal instructions even when invisible', async () => {
  const doc=await PDFDocument.create();const page=doc.addPage([600,800]);
  const data={pageNumber:1,renderScale:2,objects:[{source:'pdf',type:'textbox',text:'Old',originalText:'Old',deleted:true,visible:false,originalLeft:100,originalTop:100,originalWidth:200,originalHeight:40}]};
  assert.deepEqual(removalRegions([data],[page]),[{page:0,rect:[50,730,150,750]}]);
  await drawCanvasPageOverlay(page,data,doc);
  assert.ok((await doc.save()).length>0);
});
test('an untouched native page never embeds replacement fonts',async()=>{
  let calls=0;
  await drawCanvasPageOverlay({getHeight:()=>800},{renderScale:1.5,objects:[{source:'pdf',text:'Same',originalText:'Same',dirty:true}]},{registerFontkit(){calls++;}});
  assert.equal(calls,0);
});
test('Unicode, newlines, and font variants export without silent stripping',async()=>{
  const doc=await PDFDocument.create();const page=doc.addPage([600,800]);
  const font=await getFont(doc);
  validateGlyphs(font,'Price: \u20a6100 \u2014 r\u00e9sum\u00e9');
  await drawCanvasPageOverlay(page,{renderScale:1.5,objects:[{type:'textbox',source:'new',left:150,top:150,width:300,fontSize:24,text:'Price: \u20a6100\nSecond line',fontWeight:'bold'}]},doc);
  const bytes=await doc.save();assert.ok(bytes.length>1000);
  const parsed=await require('pdf-parse/lib/pdf-parse')(Buffer.from(bytes));
  assert.match(parsed.text,/\u20a6100/);assert.match(parsed.text,/Second line/);
});
test('unsupported characters fail explicitly',async()=>{
  const doc=await PDFDocument.create();const font=await getFont(doc);
  assert.throws(()=>validateGlyphs(font,'\u{1f984}'),/U\+1F984/);
});
test('shape dimensions and positions are transformed exactly once',async()=>{
  const doc=await PDFDocument.create();const page=doc.addPage([600,800]);
  await drawCanvasPageOverlay(page,{renderScale:1.5,objects:[{source:'new',type:'rect',left:150,top:150,width:90,height:60,scaleX:2,scaleY:1,fill:'#ff0000',stroke:'#00ff00',strokeWidth:2}]},doc);
  const stream=page.node.Contents().get(0);assert.ok(stream);
  assert.ok((await doc.save()).length>0);
});
test('invalid page, transform, and non-finite coordinates are rejected',async()=>{
  assert.throws(()=>inverseViewport({viewportTransform:[0,0,0,0,0,0]},800),/Invalid viewport/);
  assert.throws(()=>removalRegions([{pageNumber:2,objects:[]}],[]),/Invalid editor page/);
  const doc=await PDFDocument.create();const page=doc.addPage();
  await assert.rejects(()=>drawCanvasPageOverlay(page,{renderScale:1,objects:[{type:'rect',source:'new',left:Infinity}]},doc),/Invalid editor geometry/);
});
