const fs=require('fs');
const path=require('path');
const {run}=require('./subprocess');
const runPythonScript=async(script,args)=>{
  const candidates=[];
  if(process.env.PYTHON_EXECUTABLE)candidates.push([process.env.PYTHON_EXECUTABLE,[]]);
  const local=path.resolve(__dirname,'../../../.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
  if(fs.existsSync(local))candidates.push([local,[]]);
  if(process.platform==='win32')candidates.push(['py',['-3']]);
  candidates.push([process.platform==='win32'?'python':'python3',[]]);
  for(const [command,prefix]of candidates){
    try{return await run(command,[...prefix,script,...args]);}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  throw new Error('Python is unavailable. Install the server requirements and configure PYTHON_EXECUTABLE.');
};
const renderPdfPages=async(input,pages,outDir,format='png',maxDimension=2400)=>{
  await runPythonScript(path.join(__dirname,'renderPdf.py'),[input,JSON.stringify(pages),outDir,format,String(maxDimension)]);
  return pages.map(page=>({page,path:path.join(outDir,`page-${page}.${format}`)}));
};
module.exports={runPythonScript,renderPdfPages};
