const fs=require('fs');
const path=require('path');
const {run}=require('./subprocess');
const runPythonScript=async(script,args,options={})=>{
  const candidates=[];
  if(process.env.PYTHON_EXECUTABLE)candidates.push([process.env.PYTHON_EXECUTABLE,[]]);
  const local=path.resolve(__dirname,'../../../.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
  if(fs.existsSync(local))candidates.push([local,[]]);
  if(process.platform==='win32')candidates.push(['py',['-3']]);
  candidates.push([process.platform==='win32'?'python':'python3',[]]);
  for(const [command,prefix]of candidates){
    try{return await run(command,[...prefix,script,...args],options);}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  throw new Error('Python is unavailable. Install the server requirements and configure PYTHON_EXECUTABLE.');
};
// Fonts and rendered pages can contain megabytes of base64 data. Use a file
// for those JSON results rather than filling a subprocess stdout pipe.
const runPythonJson=async(script,args)=>{
  const work=await fs.promises.mkdtemp(path.join(require('os').tmpdir(),'pdfswift-json-'));
  try{
    const output=path.join(work,'result.json');
    await runPythonScript(script,[...args,'--output',output]);
    return JSON.parse(await fs.promises.readFile(output,'utf8'));
  }finally{await fs.promises.rm(work,{recursive:true,force:true});}
};
const renderPdfPages=async(input,pages,outDir,format='png',maxDimension=2400)=>{
  await runPythonScript(path.join(__dirname,'renderPdf.py'),[input,JSON.stringify(pages),outDir,format,String(maxDimension)]);
  return pages.map(page=>({page,path:path.join(outDir,`page-${page}.${format}`)}));
};
module.exports={runPythonScript,runPythonJson,renderPdfPages};
