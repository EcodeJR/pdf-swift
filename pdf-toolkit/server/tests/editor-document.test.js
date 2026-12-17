const test=require('node:test');
const assert=require('node:assert/strict');
const {planEditorDocument}=require('../utils/editorDocument');
test('flow exports may append bounded pages without allowing native deletions on new pages',()=>{
  const data={layoutMode:'flow',addedPages:[{width:600,height:800}],pages:[{pageNumber:1,objects:[]},{pageNumber:2,objects:[{source:'new'}]}]};
  assert.equal(planEditorDocument(data,1).sourcePages.length,1);
  assert.throws(()=>planEditorDocument({...data,layoutMode:undefined},1),/Invalid added/);
  assert.throws(()=>planEditorDocument({...data,addedPages:[{width:NaN,height:800}]},1),/size/);
  assert.throws(()=>planEditorDocument({...data,pages:[data.pages[1],data.pages[0]]},1),/ordered/);
  assert.throws(()=>planEditorDocument({...data,pages:[data.pages[0],{pageNumber:2,objects:[{source:'pdf'}]}]},1),/source text/);
  assert.throws(()=>planEditorDocument({...data,addedPages:Array(200).fill({width:600,height:800})},1),/Invalid added/);
});
test('flow can shrink output only when discarded pages contain deletion instructions',()=>{
  const data={layoutMode:'flow',outputPageCount:1,pages:[{pageNumber:1,objects:[{source:'new'}]},{pageNumber:2,objects:[{source:'pdf',deleted:true}]}]};
  assert.equal(planEditorDocument(data,2).outputPageCount,1);
  assert.throws(()=>planEditorDocument({...data,layoutMode:undefined},2),/output page count/);
  assert.throws(()=>planEditorDocument({...data,pages:[data.pages[0],{pageNumber:2,objects:[{source:'new'}]}]},2),/discard/);
});

test('large flow exports can grow from 100 source pages to 200 output pages',()=>{
  const data={layoutMode:'flow',addedPages:Array.from({length:100},()=>({width:600,height:800})),
    pages:Array.from({length:200},(_,i)=>({pageNumber:i+1,objects:[{source:'new'}]}))};
  const plan=planEditorDocument(data,100);
  assert.equal(plan.outputPageCount,200);
  assert.equal(plan.sourcePages.length,100);
  assert.equal(plan.added.length,100);
  assert.throws(()=>planEditorDocument({...data,addedPages:[...data.addedPages,{width:600,height:800}]},100),/Invalid added/);
});
