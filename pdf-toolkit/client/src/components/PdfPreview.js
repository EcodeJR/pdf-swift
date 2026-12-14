import { previewWorkerUrl, previewOptions } from '../lib/pdfConfig';
import React, { useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { FiX, FiChevronLeft, FiChevronRight, FiMinus, FiPlus } from 'react-icons/fi';
import Modal from './Modal';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
pdfjs.GlobalWorkerOptions.workerSrc = previewWorkerUrl;
export default function PdfPreview({
  file,
  onClose
}) {
  const [numPages, setNumPages] = useState(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(700);
  const [failed, setFailed] = useState(false);
  const viewport = useRef(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(180, Math.min(760, entry.contentRect.width - 32))));
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  return <Modal label="PDF Preview" onClose={onClose} className="pdf-preview-modal">
    <header className="preview-header">
      <div>
        <h2>PDF Preview</h2>
        <p>Review your document before sharing.</p>
      </div>
      <button aria-label="Close PDF preview" onClick={onClose}>
        <FiX />
      </button>
    </header>
    <div ref={viewport} className="preview-viewport">
      <Document options={previewOptions} file={file} onLoadSuccess={({
        numPages
      }) => {
        setNumPages(numPages);
        setFailed(false);
      }} onLoadError={() => setFailed(true)} loading={<p role="status" className="p-8 text-center">Loading PDF…</p>} error={<div role="alert" className="p-8 text-center text-red-700">
        <h3 className="font-semibold">This PDF could not be previewed.</h3>
        <p className="mt-2 text-sm">Close the preview and try opening the downloaded file.</p>
      </div>}>
        <Page pageNumber={page} width={width} scale={zoom} renderTextLayer renderAnnotationLayer className="shadow-lg" />
      </Document>
    </div>
    <footer className="preview-controls">
      <div>
        <button aria-label="Previous page" disabled={!numPages || page <= 1 || failed} onClick={() => setPage(value => Math.max(1, value - 1))}>
          <FiChevronLeft />
        </button>
        <span role="status">Page {page} of {numPages || '…'}
        </span>
        <button aria-label="Next page" disabled={!numPages || page >= numPages || failed} onClick={() => setPage(value => Math.min(numPages, value + 1))}>
          <FiChevronRight />
        </button>
      </div>
      <div>
        <button aria-label="Zoom out" disabled={zoom <= .5} onClick={() => setZoom(value => Math.max(.5, Number((value - .25).toFixed(2))))}>
          <FiMinus />
        </button>
        <button aria-label="Reset zoom" onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%</button>
        <button aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom(value => Math.min(2, value + .25))}>
          <FiPlus />
        </button>
      </div>
    </footer>
  </Modal>;
}
