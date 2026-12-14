import { FiFileText, FiTable, FiImage, FiMinimize2, FiLayers, FiScissors, FiEdit3, FiLock, FiUnlock, FiDroplet } from 'react-icons/fi';

export const toolCategories = ['All tools', 'Convert', 'Organize', 'Edit & secure'];
export const toolCatalog = [
  { name: 'Edit PDF', path: '/edit-pdf', icon: FiEdit3, category: 'Edit & secure', description: 'Edit existing text, add annotations, or let paragraphs flow across pages.', tone: 'green', featured: true },
  { name: 'Merge PDF', path: '/merge-pdf', icon: FiLayers, category: 'Organize', description: 'Bring multiple documents together in one PDF.', tone: 'violet' },
  { name: 'Compress PDF', path: '/compress-pdf', icon: FiMinimize2, category: 'Organize', description: 'Make documents smaller and easier to share.', tone: 'orange' },
  { name: 'PDF to Word', path: '/pdf-to-word', icon: FiFileText, category: 'Convert', description: 'Turn PDF content into an editable Word document.', tone: 'blue' },
  { name: 'PDF to Excel', path: '/pdf-to-excel', icon: FiTable, category: 'Convert', description: 'Extract tables into an Excel spreadsheet.', tone: 'green' },
  { name: 'PDF to JPG', path: '/pdf-to-jpg', icon: FiImage, category: 'Convert', description: 'Save your PDF pages as individual images.', tone: 'violet' },
  { name: 'Word to PDF', path: '/word-to-pdf', icon: FiFileText, category: 'Convert', description: 'Create a PDF from your Word document.', tone: 'blue' },
  { name: 'Excel to PDF', path: '/excel-to-pdf', icon: FiTable, category: 'Convert', description: 'Make your spreadsheet ready to share as a PDF.', tone: 'green' },
  { name: 'JPG to PDF', path: '/jpg-to-pdf', icon: FiImage, category: 'Convert', description: 'Collect your images into a single PDF.', tone: 'orange' },
  { name: 'Split PDF', path: '/split-pdf', icon: FiScissors, category: 'Organize', description: 'Keep the pages you need in a separate document.', tone: 'violet' },
  { name: 'Watermark PDF', path: '/watermark-pdf', icon: FiDroplet, category: 'Edit & secure', description: 'Add a text watermark to your pages.', tone: 'blue' },
  { name: 'Protect PDF', path: '/protect-pdf', icon: FiLock, category: 'Edit & secure', description: 'Add password protection to your document.', tone: 'orange' },
  { name: 'Unlock PDF', path: '/unlock-pdf', icon: FiUnlock, category: 'Edit & secure', description: 'Remove protection using the document password.', tone: 'green' },
];

