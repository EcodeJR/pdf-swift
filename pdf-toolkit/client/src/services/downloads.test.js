/** @jest-environment node */
import api from './api';
import {fetchDownload} from './downloads';
jest.mock('./api',()=>({defaults:{baseURL:'http://localhost:5000/api'},get:jest.fn()}));
beforeAll(()=>{global.window={location:{origin:'http://localhost:3000'}};global.Blob=require('buffer').Blob;});
afterAll(()=>{delete global.window;delete global.Blob;});
afterEach(()=>jest.clearAllMocks());
test.each([['a.pdf',[37,80,68,70,45]],['a.docx',[80,75,3,4]],['a.xlsx',[80,75,3,4]],['a.jpg',[255,216,255]],['a.png',[137,80,78,71]]])('downloads %s using its actual format',async(name,bytes)=>{
  api.get.mockResolvedValue({data:new Uint8Array(bytes).buffer,headers:{'content-type':'application/octet-stream'}});
  expect((await fetchDownload('/api/convert/download/file?token=guest',name)).size).toBe(bytes.length);
  expect(api.get).toHaveBeenCalledWith('http://localhost:5000/api/convert/download/file?token=guest',{responseType:'arraybuffer'});
});
test('does not send authorization to an unrelated origin',async()=>{
  await expect(fetchDownload('https://example.com/steal','a.pdf')).rejects.toThrow('Invalid download link');
  expect(api.get).not.toHaveBeenCalled();
});
test('rejects an HTML error page instead of saving it as a PDF',async()=>{
  api.get.mockResolvedValue({data:new Uint8Array([60,104,116,109,108]).buffer,headers:{}});
  await expect(fetchDownload('/api/convert/download/a.pdf','a.pdf')).rejects.toThrow('expected file');
});
