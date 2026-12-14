const capabilities = require('../config/capabilities');

// Only flow mode can append pages. Native removal instructions always target source pages.
const planEditorDocument = (data, originalCount) => {
  if (!Array.isArray(data.pages)) throw new Error('Invalid edited pages');
  const added = data.addedPages || [];
  const flow = data.layoutMode === 'flow';
  if (!Array.isArray(added) || (!flow && added.length) || (flow && originalCount + added.length > Math.min(200, capabilities.maxPages))) throw new Error('Invalid added pages');
  if (added.some(page => !Number.isFinite(page.width) || !Number.isFinite(page.height) || page.width < 72 || page.height < 72 || page.width > 2000 || page.height > 2000)) throw new Error('Invalid added page size');
  const total = originalCount + added.length;
  const outputPageCount=data.outputPageCount??total;
  if(!Number.isInteger(outputPageCount)||outputPageCount<1||outputPageCount>total||(!flow&&outputPageCount!==total))throw new Error('Invalid output page count');
  const numbers = data.pages.map(page => page.pageNumber);
  if (data.pages.length > total || numbers.some(n => !Number.isInteger(n) || n < 1 || n > total) || new Set(numbers).size !== numbers.length) throw new Error('Invalid edited pages');
  if (flow && (data.pages.length !== total || numbers.some((n, i) => n !== i + 1))) throw new Error('Flow pages must be complete and ordered');
  for (const page of data.pages) {
    if (!Array.isArray(page.objects) || page.objects.length > 10000) throw new Error('Invalid editor objects');
    if (page.pageNumber > originalCount && page.objects.some(object => object.source === 'pdf')) throw new Error('New pages cannot remove source text');
    if(page.pageNumber>outputPageCount && page.objects.some(object=>!object.deleted))throw new Error('Cannot discard a page containing flow content');
  }
  return { added, outputPageCount, sourcePages: data.pages.filter(page => page.pageNumber <= originalCount) };
};
module.exports = { planEditorDocument };
