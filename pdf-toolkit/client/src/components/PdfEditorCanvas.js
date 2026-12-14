import {pdfWorkerUrl,pdfOptions} from '../lib/pdfConfig';
import Modal from './Modal';
import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  Canvas as FabricCanvasClass,
  Circle as FabricCircleClass,
  IText as FabricITextClass,
  Image as FabricImageClass,
  Line as FabricLineClass,
  Path as FabricPathClass,
  Rect as FabricRectClass,
  Textbox as FabricTextboxClass
} from 'fabric';
/* eslint-disable react-hooks/exhaustive-deps */
import {
  FiArrowDown,
  FiArrowUp,
  FiBold,
  FiCircle,
  FiImage,
  FiItalic,
  FiMinus,
  FiMoreHorizontal,
  FiSave,
  FiSquare,
  FiTrash2,
  FiType,
  FiUnderline,
  FiX,
  FiChevronLeft,
  FiChevronRight,
  FiRotateCcw,
  FiRotateCw,
  FiAlignLeft,
  FiAlignCenter,
  FiAlignRight
} from 'react-icons/fi';
import api from '../services/api';
import { groupTextItems, textGlyphs } from '../lib/editorLayout';
import { draftKey, saveDraft, loadDraft, deleteDraft } from '../services/editorDrafts';

// Use the bundled local worker so the app does not depend on CDN fetches.
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const FabricCanvas = FabricCanvasClass;
const FabricIText = FabricITextClass;
const FabricRect = FabricRectClass;
const FabricCircle = FabricCircleClass;
const FabricLine = FabricLineClass;
const FabricPath = FabricPathClass;
const FabricImage = FabricImageClass;
const FabricTextbox = FabricTextboxClass;

const FONT_FAMILIES = [{label:'Noto Sans',value:'Noto Sans'}];

const TEXT_TYPES = new Set(['i-text', 'textbox', 'text']);

const getScaledDimension = (object, axis) => {
  const scaleKey = axis === 'width' ? 'scaleX' : 'scaleY';
  const sizeKey = axis === 'width' ? 'width' : 'height';
  const scale = Number(object?.[scaleKey] ?? 1);
  const size = Number(object?.[sizeKey] ?? 0);
  return Math.max(0, size * scale);
};

// ─── Font variant helper ──────────────────────────────────────────────────────
// Extracts fontWeight and fontStyle from a PostScript-style font name string.
// Used as a secondary fallback when PDF.js style objects don't carry these.
const parseFontVariant = (fontName) => {
  const name = String(fontName || '');
  const isBold = /bold/i.test(name) || /-B(d|old)?$/i.test(name) || /MT-Bold/i.test(name) || /Black$/i.test(name) || /Heavy$/i.test(name) || /Demi/i.test(name) || /SemiBold/i.test(name) || /ExtraBold/i.test(name);
  const isItalic = /italic/i.test(name) || /oblique/i.test(name) || /-It(a|al)?$/i.test(name) || /-Slanted/i.test(name);
  return {
    fontWeight: isBold ? 'bold' : 'normal',
    fontStyle: isItalic ? 'italic' : 'normal'
  };
};

// ─── PDF → Web font mapping ───────────────────────────────────────────────────
// Maps PostScript/PDF font family names to web-safe equivalents.
// Add new entries here when you see console warnings about unmapped fonts.
// A bundled font gives the browser and PDF exporter identical glyph metrics.
const mapPdfFontToWebFont = () => 'Noto Sans';

const extractCanvasSnapshot = (canvas, currentPage, pageMeta = {}) => {
  if (!canvas) {
    return null;
  }

  const objects = canvas
    .getObjects()
    .filter((object) => object && !['background','mask'].includes(object.source))
    .map((object) => {
      const matrix = object.group && ['activeSelection','activeselection'].includes(object.group.type) ? object.calcTransformMatrix() : null;
      const decomposition = matrix ? pdfjsLib.Util.singularValueDecompose2dScale(matrix) : null;
      const center = matrix ? {x:matrix[4],y:matrix[5]} : null;
      const rotation = matrix ? Math.atan2(matrix[1],matrix[0])*180/Math.PI : Number(object.angle ?? 0);
      const scaleX = decomposition ? decomposition[0] : Number(object.scaleX ?? 1);
      const scaleY = decomposition ? decomposition[1] : Number(object.scaleY ?? 1);
      const rad=rotation*Math.PI/180;
      const left=center ? center.x-Math.cos(rad)*object.width*scaleX/2+Math.sin(rad)*object.height*scaleY/2 : Number(object.left ?? 0);
      const top=center ? center.y-Math.sin(rad)*object.width*scaleX/2-Math.cos(rad)*object.height*scaleY/2 : Number(object.top ?? 0);
      const base = {
        id: object.id || `${object.type}-${Date.now()}`,
        type: object.type,
        source: object.source || 'new',
        deleted: Boolean(object.deleted),
        visible: object.visible !== false,
        left, top, angle:rotation, scaleX, scaleY,
        opacity: Number(object.source === 'pdf' ? (object.contentOpacity ?? 1) : (object.opacity ?? 1)),
        modified: Boolean(object.modified)
      };

      if (TEXT_TYPES.has(object.type)) {
        const renderScale = Number(pageMeta.renderScale ?? 1) || 1;
        const rawTransform = Array.isArray(object.rawTransform) ? object.rawTransform : null;
        const pdfLeft = Number(object.pdfLeft ?? rawTransform?.[4] ?? object.left ?? 0);
        const pdfBaselineY = Number(object.pdfBaselineY ?? rawTransform?.[5] ?? object.top ?? 0);
        const pdfFontSize = Number(
          object.pdfFontSize ??
          (rawTransform ? Math.hypot(rawTransform?.[2] || 0, rawTransform?.[3] || 0) : Number(object.fontSize ?? 16))
        );
        const pdfWidth = Number(object.pdfWidth ?? (Number(getScaledDimension(object, 'width')) / renderScale));
        const pdfHeight = Number(object.pdfHeight ?? (Number(getScaledDimension(object, 'height')) / renderScale));
        const pdfTop = Number(object.pdfTop ?? (pdfBaselineY - pdfFontSize));

        return {
          ...base,
          text: object.text || '',
          originalText: object.originalText || object.text || '',
          originalLeft: Number(object.originalLeft ?? object.left ?? 0),
          originalTop: Number(object.originalTop ?? object.top ?? 0),
          originalWidth: Number(object.originalWidth ?? getScaledDimension(object, 'width')),
          originalHeight: Number(object.originalHeight ?? getScaledDimension(object, 'height')),
          originalFontFamily: object.originalFontFamily || object.fontFamily || 'Noto Sans',
          originalFontWeight: object.originalFontWeight || object.fontWeight || 'normal',
          originalFontStyle: object.originalFontStyle || object.fontStyle || 'normal',
          originalPdfFontName: object.originalPdfFontName || object.pdfFontName || '',
          pdfLeft,
          pdfBaselineY,
          pdfTop,
          pdfWidth,
          pdfHeight,
          pdfFontSize,
          width: Number(object.width ?? 0),
          height: Number(object.height ?? 0),
          fontSize: Number(object.fontSize ?? 16),
          fontFamily: object.fontFamily || 'Helvetica',
          fill: object.fill || '#111827',
          fontWeight: object.fontWeight || 'normal',
          fontStyle: object.fontStyle || 'normal',
          underline: Boolean(object.underline),
          textAlign: object.textAlign || 'left',
          lineHeight: Number(object.lineHeight ?? 1.16),
          modified: Boolean(object.modified),
          originalRegions: object.originalRegions,
          styles: JSON.parse(JSON.stringify(object.styles || {})),
          glyphs: textGlyphs(object)
        };
      }

      if (object.type === 'image') {
        return {
          ...base,
          src: object.sourceUrl || object.src || object.getSrc?.() || '',
          originalWidth: Number(object.originalWidth ?? getScaledDimension(object, 'width')),
          originalHeight: Number(object.originalHeight ?? getScaledDimension(object, 'height')),
          width: Number(object.width || 0),
          height: Number(object.height || 0),
          sourceUrl: object.sourceUrl || object.src || object.getSrc?.() || ''
        };
      }

      if (object.type === 'rect') {
        return {
          ...base,
          width: Number(object.width || 0),
          height: Number(object.height || 0),
          fill: object.fill || 'rgba(0,0,0,0)',
          stroke: object.stroke || undefined,
          strokeWidth: Number(object.strokeWidth ?? 0),
          rx: Number(object.rx ?? 0),
          ry: Number(object.ry ?? 0)
        };
      }

      if (object.type === 'circle') {
        return {
          ...base,
          radius: Number(object.radius ?? 0),
          width: Number(object.width || 0),
          height: Number(object.height || 0),
          fill: object.fill || 'rgba(0,0,0,0)',
          stroke: object.stroke || undefined,
          strokeWidth: Number(object.strokeWidth ?? 0)
        };
      }

      if (object.type === 'line') {
        return {
          ...base,
          x1: Number(object.x1 ?? 0),
          y1: Number(object.y1 ?? 0),
          x2: Number(object.x2 ?? 0),
          y2: Number(object.y2 ?? 0),
          stroke: object.stroke || '#111827',
          strokeWidth: Number(object.strokeWidth ?? 1)
        };
      }

      if (object.type === 'path') {
        return {
          ...base,
          path: object.path,
          fill: object.fill || 'rgba(0,0,0,0)',
          stroke: object.stroke || '#111827',
          strokeWidth: Number(object.strokeWidth ?? 1)
        };
      }

      return base;
    });

  return {
    pageNumber: currentPage,
    pageWidth: Number(pageMeta.pageWidth ?? canvas.getWidth()),
    pageHeight: Number(pageMeta.pageHeight ?? canvas.getHeight()),
    renderScale: Number(pageMeta.renderScale ?? 1),
    backgroundDataUrl: pageMeta.backgroundDataUrl || null,
    viewportTransform: pageMeta.viewportTransform,
    objects
  };
};

const createCanvasImage = url => FabricImage.fromURL(url, {crossOrigin:url.startsWith('data:')?undefined:'anonymous'});
const isValidRenderedDataUrl = value => typeof value === 'string' && value.startsWith('data:image/');

const getSafeRenderScale = (page, preferredScale = 1.5) => {
  const baseViewport = page.getViewport({ scale: 1 });
  const MAX_DIMENSION = 2200;
  const MAX_PIXELS = 6_000_000;

  const widthAtPreferred = baseViewport.width * preferredScale;
  const heightAtPreferred = baseViewport.height * preferredScale;
  const pixelCountAtPreferred = widthAtPreferred * heightAtPreferred;

  const scaleByDimension = Math.min(
    MAX_DIMENSION / Math.max(baseViewport.width, 1),
    MAX_DIMENSION / Math.max(baseViewport.height, 1)
  );
  const scaleByPixels = Math.sqrt(MAX_PIXELS / Math.max(baseViewport.width * baseViewport.height, 1));

  if (widthAtPreferred <= MAX_DIMENSION && heightAtPreferred <= MAX_DIMENSION && pixelCountAtPreferred <= MAX_PIXELS) {
    return preferredScale;
  }

  return Math.max(0.5, Math.min(preferredScale, scaleByDimension, scaleByPixels));
};

const createFabricObjectFromSerialized = async (item) => {
  if (!item || !item.type) return null;

  if (TEXT_TYPES.has(item.type)) {
    const FabricTextClass = item.type === 'textbox' ? FabricTextbox : FabricIText;
    const text = new FabricTextClass(item.text || '', {
      left: Number(item.left ?? 0),
      top: Number(item.top ?? 0),
      fontSize: Number(item.fontSize ?? 16),
      fontFamily: item.fontFamily || 'Helvetica',
      fill: item.fill || '#111827',
      backgroundColor: undefined,
      styles: item.styles || {},
      fontWeight: item.fontWeight || 'normal',
      fontStyle: item.fontStyle || 'normal',
      underline: Boolean(item.underline),
      textAlign: item.textAlign || 'left',
      lineHeight: Number(item.lineHeight ?? 1.16),
      opacity: Number(item.opacity ?? 1),
      angle: Number(item.angle ?? 0),
      scaleX: Number(item.scaleX ?? 1),
      scaleY: Number(item.scaleY ?? 1),
      editable: true,
      transparentCorners: false,
      hasBorders: true,
      hasControls: true,
      objectCaching: false,
      lockScalingY: false,
      lockScalingX: false,
      splitByGrapheme: false,
      width: Number(item.width ?? 0),
      source: item.source || 'new',
      deleted: Boolean(item.deleted),
      visible: item.visible !== false,
      modified: Boolean(item.modified)
    });

    text.modified = Boolean(item.modified);
    text.originalRegions = item.originalRegions;
    text.contentOpacity = Number(item.opacity ?? 1);
    if (item.source === 'pdf' && !item.modified) text.set('opacity', 0);
    text.id = item.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    text.originalText = item.originalText || item.text || '';
    text.originalLeft = Number(item.originalLeft ?? item.left ?? 0);
    text.originalTop = Number(item.originalTop ?? item.top ?? 0);
    text.originalWidth = Number(item.originalWidth ?? item.width ?? text.width ?? 0);
    text.originalHeight = Number(item.originalHeight ?? item.height ?? text.height ?? 0);
    text.originalFontFamily = item.originalFontFamily || item.fontFamily || 'Helvetica';
    text.originalFontWeight = item.originalFontWeight || item.fontWeight || 'normal';
    text.originalFontStyle = item.originalFontStyle || item.fontStyle || 'normal';
    text.originalPdfFontName = item.originalPdfFontName || item.pdfFontName || '';
    text.pdfLeft = Number(item.pdfLeft ?? item.left ?? 0);
    text.pdfBaselineY = Number(item.pdfBaselineY ?? item.top ?? 0);
    text.pdfTop = Number(item.pdfTop ?? item.top ?? 0);
    text.pdfWidth = Number(item.pdfWidth ?? item.width ?? text.width ?? 0);
    text.pdfHeight = Number(item.pdfHeight ?? item.height ?? text.height ?? 0);
    text.pdfFontSize = Number(item.pdfFontSize ?? item.fontSize ?? text.fontSize ?? 16);
    text.pdfFontName = item.pdfFontName || item.originalPdfFontName || '';
    return text;
  }

  if (item.type === 'image') {
    const image = await createCanvasImage(item.src || item.sourceUrl);
    if (!image) return null;

    image.set({
      left: Number(item.left ?? 0),
      top: Number(item.top ?? 0),
      angle: Number(item.angle ?? 0),
      scaleX: Number(item.scaleX ?? 1),
      scaleY: Number(item.scaleY ?? 1),
      opacity: Number(item.opacity ?? 1),
      source: item.source || 'new',
      sourceUrl: item.src || item.sourceUrl || '',
      deleted: Boolean(item.deleted),
      visible: item.visible !== false,
      dirty: Boolean(item.dirty),
      selectable: true,
      hasControls: true,
      hasBorders: true
    });

    image.id = item.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    image.originalWidth = Number(item.originalWidth ?? item.width ?? image.width ?? 0);
    image.originalHeight = Number(item.originalHeight ?? item.height ?? image.height ?? 0);
    return image;
  }

  if (item.type === 'rect') {
    const rect = new FabricRect({
      left: Number(item.left ?? 0),
      top: Number(item.top ?? 0),
      width: Number(item.width ?? 0),
      height: Number(item.height ?? 0),
      fill: item.fill || 'rgba(0,0,0,0)',
      stroke: item.stroke || undefined,
      strokeWidth: Number(item.strokeWidth ?? 0),
      rx: Number(item.rx ?? 0),
      ry: Number(item.ry ?? 0),
      angle: Number(item.angle ?? 0),
      scaleX: Number(item.scaleX ?? 1),
      scaleY: Number(item.scaleY ?? 1),
      opacity: Number(item.opacity ?? 1),
      source: item.source || 'new',
      deleted: Boolean(item.deleted),
      visible: item.visible !== false,
      dirty: Boolean(item.dirty)
    });
    rect.id = item.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return rect;
  }

  if (item.type === 'circle') {
    const circle = new FabricCircle({
      left: Number(item.left ?? 0),
      top: Number(item.top ?? 0),
      radius: Number(item.radius ?? 0),
      fill: item.fill || 'rgba(0,0,0,0)',
      stroke: item.stroke || undefined,
      strokeWidth: Number(item.strokeWidth ?? 0),
      angle: Number(item.angle ?? 0),
      scaleX: Number(item.scaleX ?? 1),
      scaleY: Number(item.scaleY ?? 1),
      opacity: Number(item.opacity ?? 1),
      source: item.source || 'new',
      deleted: Boolean(item.deleted),
      visible: item.visible !== false,
      dirty: Boolean(item.dirty)
    });
    circle.id = item.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return circle;
  }

  if (item.type === 'line') {
    const line = new FabricLine([
      Number(item.x1 ?? 0),
      Number(item.y1 ?? 0),
      Number(item.x2 ?? 0),
      Number(item.y2 ?? 0)
    ], {
      left: Number(item.left ?? 0),
      top: Number(item.top ?? 0),
      stroke: item.stroke || '#111827',
      strokeWidth: Number(item.strokeWidth ?? 1),
      angle: Number(item.angle ?? 0),
      scaleX: Number(item.scaleX ?? 1),
      scaleY: Number(item.scaleY ?? 1),
      opacity: Number(item.opacity ?? 1),
      source: item.source || 'new',
      deleted: Boolean(item.deleted),
      visible: item.visible !== false,
      dirty: Boolean(item.dirty)
    });
    line.id = item.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return line;
  }

  if (item.type === 'path') {
    const path = new FabricPath(item.path || item.pathData || [], {
      left: Number(item.left ?? 0),
      top: Number(item.top ?? 0),
      fill: item.fill || 'rgba(0,0,0,0)',
      stroke: item.stroke || '#111827',
      strokeWidth: Number(item.strokeWidth ?? 1),
      angle: Number(item.angle ?? 0),
      scaleX: Number(item.scaleX ?? 1),
      scaleY: Number(item.scaleY ?? 1),
      opacity: Number(item.opacity ?? 1),
      source: item.source || 'new',
      deleted: Boolean(item.deleted),
      visible: item.visible !== false,
      dirty: Boolean(item.dirty)
    });
    path.id = item.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return path;
  }

  return null;
};

const PdfEditorCanvas = ({ file, onSave, onCancel }) => {
  const canvasRef = useRef(null);
  const fabricCanvasRef = useRef(null);
  const pdfDocRef = useRef(null);
  const loadingTaskRef = useRef(null);
  const pageCacheRef = useRef(new Map());
  const pageStateRef = useRef(new Map());
  const historyRef = useRef(new Map());
  const suppressHistoryRef = useRef(false);
  const isLoadingPageRef = useRef(false);
  const imageInputRef = useRef(null);
  const fileBufferRef = useRef(null);

  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const currentPageRef = useRef(1);
  const actionsRef = useRef({});
  const draftIdRef = useRef(null);
  const draftTimerRef = useRef(null);
  const hasChangesRef = useRef(false);
  const [draftStatus, setDraftStatus] = useState('');
  const [saveError, setSaveError] = useState(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const [loading, setLoading] = useState(true);
  const [loadingMessage, setLoadingMessage] = useState('Preparing PDF...');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [selectedType, setSelectedType] = useState(null);
  const [textStyle, setTextStyle] = useState({
    fontSize: 18,
    fontFamily: 'Noto Sans',
    fill: '#111827',
    fontWeight: 'normal',
    fontStyle: 'normal',
    underline: false,
    textAlign: 'left'
  });

  const syncSelection = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const activeObject = canvas.getActiveObject();
    if (!activeObject || activeObject.type === 'activeSelection' || activeObject.source === 'background') {
      setSelectedType(null);
      return;
    }

    setSelectedType(activeObject.type);

    if (TEXT_TYPES.has(activeObject.type)) {
      setTextStyle({
        fontSize: Number(activeObject.fontSize ?? 18),
        fontFamily: activeObject.fontFamily || 'Helvetica',
        fill: activeObject.fill || '#111827',
        fontWeight: activeObject.fontWeight || 'normal',
        fontStyle: activeObject.fontStyle || 'normal',
        underline: Boolean(activeObject.underline),
        textAlign: activeObject.textAlign || 'left'
      });
    }
  };

  const scheduleDraft = () => {
    clearTimeout(draftTimerRef.current);
    if (!draftIdRef.current || !hasChangesRef.current) return;
    setDraftStatus('Saving draft...');
    draftTimerRef.current = setTimeout(async () => {
      draftTimerRef.current = null;
      try {
        await saveDraft({key:draftIdRef.current,file,pages:Array.from(pageStateRef.current.values()).map(({backgroundDataUrl,...page})=>page)});
        setDraftStatus('Draft saved on this device for 24 hours');
      } catch { setDraftStatus('Draft could not be saved. Download your edits before leaving.'); }
    }, 400);
  };

  const pushHistory = () => {
    const currentPage = currentPageRef.current;
    const canvas = fabricCanvasRef.current;
    if (!canvas || suppressHistoryRef.current || isLoadingPageRef.current) {
      return;
    }

    const snapshot = extractCanvasSnapshot(canvas, currentPage, pageCacheRef.current.get(currentPage) || {});
    if (!snapshot) return;

    const existing = historyRef.current.get(currentPage) || { stack: [], index: -1 };
    const stack = existing.stack.slice(0, existing.index + 1);
    const last = stack[stack.length-1];
    if (last && JSON.stringify(last.objects) === JSON.stringify(snapshot.objects)) return;
    stack.push(snapshot);
    pageStateRef.current.set(currentPage, snapshot);
    hasChangesRef.current = true;
    scheduleDraft();

    while (stack.length > 30) {
      stack.shift();
    }

    historyRef.current.set(currentPage, {
      stack,
      index: stack.length - 1
    });
  };

  const getCurrentPageSerialized = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return null;
    return extractCanvasSnapshot(canvas, currentPageRef.current, pageCacheRef.current.get(currentPageRef.current) || {});
  };

  const restoreSnapshot = async (snapshot) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || !snapshot) return;
    if (!snapshot.backgroundDataUrl) {
      const cached = pageCacheRef.current.get(snapshot.pageNumber);
      if (cached?.backgroundDataUrl) snapshot = {...snapshot,backgroundDataUrl:cached.backgroundDataUrl};
      else { await loadPageFromPdf(snapshot.pageNumber); return; }
    }



    suppressHistoryRef.current = true;
    isLoadingPageRef.current = true;
    canvas.clear();
    canvas.backgroundImage = null;
    canvas.setDimensions({
      width: Math.ceil(snapshot.pageWidth || 612),
      height: Math.ceil(snapshot.pageHeight || 792)
    });

    if (snapshot.backgroundDataUrl) {
      try {

        const background = await createCanvasImage(snapshot.backgroundDataUrl);
        if (background) {

          const bgWidth = Math.max(1, Number(background.width || 1));
          const bgHeight = Math.max(1, Number(background.height || 1));
          const targetWidth = Number(snapshot.pageWidth || 612);
          const targetHeight = Number(snapshot.pageHeight || 792);

          background.set({
            left: 0,
            top: 0,
            selectable: false,
            evented: false,
            hasBorders: false,
            hasControls: false,
            absolutePositioned: true,
            originX: 'left',
            originY: 'top',
            scaleX: targetWidth / bgWidth,
            scaleY: targetHeight / bgHeight,
            source: 'background'
          });



          canvas.backgroundImage = background;


          // Verify the background is actually visible

        } else {
          console.warn(`[DEBUG] createCanvasImage returned null for background`);
        }
      } catch (bgError) {
        console.error(`[DEBUG] Error creating background image:`, bgError);
      }
    } else {

    }

    for (const item of snapshot.objects || []) {
      const object = await createFabricObjectFromSerialized(item);
      if (!object) continue;
      canvas.add(object);
      if (item.source === 'pdf' && (item.modified || item.deleted)) addOriginalMasks(object);
      if (item.deleted || item.visible === false) {
        object.set({ visible: false, evented: false });
      }
      if (object.source === 'background') {
        canvas.sendObjectToBack(object);
      }
    }

    canvas.renderAll();


    // Force a re-render and wait a bit for background to finish rendering
    await new Promise(resolve => setTimeout(resolve, 100));
    canvas.renderAll();


    // Log all objects on canvas for verification
    const objects = canvas.getObjects();

    objects.forEach((obj, i) => {

    });

    // Check the actual canvas element
    const canvasEl = canvas.getElement();


    // Check if we can access the canvas context and see actual pixels
    if (canvasEl) {
      try {
        const ctx = canvasEl.getContext('2d');
        // Sample multiple regions to get a better picture
        const samples = [
          { x: 0, y: 0, name: 'top-left' },
          { x: Math.floor(canvasEl.width / 2), y: Math.floor(canvasEl.height / 2), name: 'center' },
          { x: canvasEl.width - 1, y: canvasEl.height - 1, name: 'bottom-right' }
        ];
        samples.forEach(sample => {
          const imageData = ctx?.getImageData(sample.x, sample.y, 1, 1);
          if (imageData) {

          }
        });
      } catch (e) {

      }
    }

    suppressHistoryRef.current = false;
    isLoadingPageRef.current = false;

    canvas.discardActiveObject();
    isLoadingPageRef.current = false;
    suppressHistoryRef.current = false;
    syncSelection();
    setLoading(false);
  };

  const loadPageFromPdf = async (pageNumber) => {

    const cached = pageCacheRef.current.get(pageNumber);
    if (cached) {

      await restoreSnapshot(cached);

      return;
    }

    const pdfDoc = pdfDocRef.current;
    if (!pdfDoc) {
      console.error(`[DEBUG] loadPageFromPdf: pdfDoc is null, returning`);
      return;
    }

    setLoading(true);
    setLoadingMessage(`Loading page ${pageNumber}...`);

    try {
      const page = await pdfDoc.getPage(pageNumber);
      const preferredScale = 1.5;
      const safeScale = getSafeRenderScale(page, preferredScale);
      let viewport = page.getViewport({ scale: safeScale });

      // Render the PDF page to a canvas
      let backgroundDataUrl = null;
      try {
        const retryScales = [safeScale, 1, 0.75, 0.5].filter((value, index, arr) => value > 0 && arr.indexOf(value) === index);


        for (const attemptScale of retryScales) {

          viewport = page.getViewport({ scale: attemptScale });


          const renderCanvas = document.createElement('canvas');
          const renderContext = renderCanvas.getContext('2d');

          if (!renderContext) {
            console.error(`[DEBUG] Page ${pageNumber}: Canvas context is NULL at scale ${attemptScale}`);
            throw new Error('Canvas context unavailable');
          }

          const DPR = Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1);
          // Backing store sized by DPR for crisp rendering; CSS size kept at viewport size
          renderCanvas.width = Math.max(1, Math.ceil(viewport.width * DPR));
          renderCanvas.height = Math.max(1, Math.ceil(viewport.height * DPR));
          renderCanvas.style.width = `${Math.ceil(viewport.width)}px`;
          renderCanvas.style.height = `${Math.ceil(viewport.height)}px`;
          // Ensure 1:1 mapping from CSS px to canvas by scaling the context
          renderContext.setTransform(DPR, 0, 0, DPR, 0, 0);



          // Check canvas initial state before render



          try {
            const renderTask = page.render({
              canvasContext: renderContext,
              viewport
            });

            await Promise.race([
              renderTask.promise,
              new Promise((_, reject) =>
                setTimeout(() => reject(new Error('Page render timeout')), 60000)
              )
            ]);

          } catch (renderPromiseError) {
            console.error(`[DEBUG] Page ${pageNumber}: Render task failed:`, renderPromiseError);
            throw renderPromiseError;
          }

          // Check canvas after render



          // Sample some pixels from across the canvas
          const samplePixels = [];
          const samplePoints = [[0, 0], [Math.floor(renderCanvas.width / 2), Math.floor(renderCanvas.height / 2)], [renderCanvas.width - 1, renderCanvas.height - 1]];
          for (const [x, y] of samplePoints) {
            const pix = renderContext.getImageData(x, y, 1, 1);
            samplePixels.push(`(${x},${y}):${pix.data[0]}`);
          }


          // Check if the canvas is blank

          const attemptedDataUrl = renderCanvas.toDataURL('image/png');


          const isValid = isValidRenderedDataUrl(attemptedDataUrl);


          if (isValid) {
            backgroundDataUrl = attemptedDataUrl;

            break;
          } else {
            console.warn(`[DEBUG] Page ${pageNumber}: Data URL validation FAILED at scale ${attemptScale}`);
          }
        }

        if (!backgroundDataUrl) {
          console.error(`[ERROR] Page ${pageNumber}: All render attempts failed`);


          // Try server-side rendering as fallback with exponential backoff on 429
          try {
            const formData = new FormData();
            if (file instanceof Blob) {
              formData.append('file', file, file.name || 'document.pdf');
            } else {
              formData.append('file', new Blob([fileBufferRef.current], { type: 'application/pdf' }), 'document.pdf');
            }
            formData.append('pages', String(pageNumber));

            const maxAttempts = 4;
            let attempt = 0;
            let lastError = null;
            while (attempt < maxAttempts && !backgroundDataUrl) {
              attempt += 1;
              try {

                const response = await api.post('/convert/render-pages', formData, {
                  headers: { 'Content-Type': 'multipart/form-data' },
                  timeout: 60000
                });

                const result = response?.data;
                if (result?.pages?.[0]?.dataUrl && isValidRenderedDataUrl(result.pages[0].dataUrl)) {
                  backgroundDataUrl = result.pages[0].dataUrl;

                  break;
                }

                lastError = new Error('Server render returned no valid page data URL');
                console.warn(`[DEBUG] Page ${pageNumber}: Server render attempt ${attempt} returned no valid data`);
              } catch (serverError) {
                lastError = serverError;
                const status = serverError?.response?.status;
                console.error(`[DEBUG] Page ${pageNumber}: Server-side fallback error on attempt ${attempt}:`, status || serverError.message || serverError);
                if (status === 429 && attempt < maxAttempts) {
                  // Exponential backoff before retrying
                  const delayMs = 500 * Math.pow(2, attempt - 1);

                  await new Promise(r => setTimeout(r, delayMs));
                  continue; // retry
                }
                // For other errors or exhausted retries, stop retrying
                break;
              }
            }

            if (!backgroundDataUrl && lastError) {
              console.warn(`[DEBUG] Page ${pageNumber}: Server fallback finished with no data:`, lastError);
            }
          } catch (serverErrorOuter) {
            console.error(`[DEBUG] Page ${pageNumber}: Server-side fallback outer error:`, serverErrorOuter);
          }

          if (!backgroundDataUrl) {
            throw new Error('Unable to rasterize page to a valid image (client and server renders failed)');
          }
        }
      } catch (renderError) {
        console.warn(`Failed to render page ${pageNumber} visually`, renderError);
        throw new Error(`Unable to render page background for page ${pageNumber}. ${renderError?.message || ''}`.trim());
      }

      const textContent = await page.getTextContent();


      // PDF.js returns coordinates in PDF user space (origin at bottom-left).
      // The rendered viewport is at renderScale, so canvas-space dimensions are:
      //   canvasWidth  = pdfPageWidth  * renderScale
      //   canvasHeight = pdfPageHeight * renderScale
      // To convert a PDF baseline Y (Y=0 at bottom) to canvas top (Y=0 at top):
      //   canvasTop = (pdfPageHeight - pdfBaselineY) * renderScale - fontSize_canvas
      // where fontSize_canvas = pdfFontSize * renderScale.
      const pdfPageHeight = page.getViewport({ scale: 1 }).height;
      const rs = viewport.scale || safeScale; // render scale

      const rawTextItems = (textContent.items || [])
        .map((item, index) => {
          const pdfFontSize = Math.max(4, Math.hypot(item.transform?.[2] || 0, item.transform?.[3] || 0) || 12);
          const pdfLeft = Number(item.transform?.[4] ?? 0);
          const pdfBaselineY = Number(item.transform?.[5] ?? 0);

          const style = textContent.styles?.[item.fontName] || {};
          const ascent = Number.isFinite(Number(style.ascent)) ? Number(style.ascent) : 0.8;
          const descent = Math.abs(Number.isFinite(Number(style.descent)) ? Number(style.descent) : 0.2);

          // Derive font family
          const fontFamily = mapPdfFontToWebFont(style.fontFamily || item.fontName);

          // Derive weight / style — PDF.js style props are primary; font-name parse is fallback
          const nameVariant = parseFontVariant(style.fontFamily || item.fontName);
          const fontWeight = style.fontWeight || nameVariant.fontWeight;
          const fontStyle = style.italic ? 'italic' : nameVariant.fontStyle;

          // Canvas-space dimensions
          const canvasFontSize = pdfFontSize * rs;
          const mapped = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const angle = Math.atan2(mapped[1],mapped[0]);
          const canvasLeft = mapped[4] + Math.sin(angle)*canvasFontSize*.879;
          // Y-flip: PDF baseline at bottom → canvas top at top
          const canvasBaselineY = mapped[5];
          const canvasTop = canvasBaselineY - Math.cos(angle)*canvasFontSize*.879;
          const canvasWidth = Math.max(canvasFontSize, Number(item.width ?? 0) * rs);
          const canvasHeight = Math.max(canvasFontSize, canvasFontSize * (ascent + descent));

          const sourceCorners = [
            [mapped[4] + Math.sin(angle)*canvasFontSize*ascent, mapped[5] - Math.cos(angle)*canvasFontSize*ascent],
            [mapped[4] + Math.cos(angle)*canvasWidth + Math.sin(angle)*canvasFontSize*ascent, mapped[5] + Math.sin(angle)*canvasWidth - Math.cos(angle)*canvasFontSize*ascent],
            [mapped[4] - Math.sin(angle)*canvasFontSize*descent, mapped[5] + Math.cos(angle)*canvasFontSize*descent],
            [mapped[4] + Math.cos(angle)*canvasWidth - Math.sin(angle)*canvasFontSize*descent, mapped[5] + Math.sin(angle)*canvasWidth + Math.cos(angle)*canvasFontSize*descent]
          ];
          const x0=Math.min(...sourceCorners.map(p=>p[0])), y0=Math.min(...sourceCorners.map(p=>p[1]));
          return {
            originalRegions:[{left:x0,top:y0,width:Math.max(...sourceCorners.map(p=>p[0]))-x0,height:Math.max(...sourceCorners.map(p=>p[1]))-y0}],
            id: `pdf-text-${pageNumber}-${index}`,
            type: 'i-text',
            source: 'pdf',
            deleted: false,
            visible: true,
            modified: false,
            text: item.str || '',
            originalText: item.str || '',
            // Canvas-space geometry (used by Fabric for display)
            left: canvasLeft,
            top: canvasTop,
            width: canvasWidth,
            height: canvasHeight,
            originalLeft: canvasLeft,
            originalTop: canvasTop,
            originalWidth: canvasWidth,
            originalHeight: canvasHeight,
            fontSize: canvasFontSize,
            originalFontSize: canvasFontSize,
            // PDF-space coordinates (used by server for reconstruction — no renderScale)
            pdfLeft,
            pdfBaselineY,
            pdfTop: pdfPageHeight - pdfBaselineY - pdfFontSize,
            pdfWidth: Math.max(pdfFontSize, Number(item.width ?? 0)),
            pdfHeight: Math.max(pdfFontSize, pdfFontSize * (ascent + descent)),
            pdfFontSize,
            // Style
            fontFamily,
            fill: '#111827',
            fontWeight,
            fontStyle,
            originalFontFamily: fontFamily,
            originalFontWeight: fontWeight,
            originalFontStyle: fontStyle,
            originalPdfFontName: item.fontName || style.fontFamily || '',
            pdfFontName: item.fontName || style.fontFamily || '',
            underline: false,
            textAlign: 'left',
            lineHeight: 1.16, // will be refined below via Y-delta measurement
            opacity: 1,
            baseline: canvasBaselineY,
            angle: Math.atan2(mapped[1], mapped[0]) * 180 / Math.PI,
            scaleX: 1,
            scaleY: 1
          };
        })
        .filter((item) => String(item.text).trim().length > 0);

      const textItems = groupTextItems(rawTextItems);



      const snapshot = {
        pageNumber,
        pageWidth: Math.ceil(viewport.width),
        pageHeight: Math.ceil(viewport.height),
        renderScale: viewport.scale || safeScale,
        backgroundDataUrl,
        viewportTransform: [...viewport.transform],
        objects: textItems
      };



      if (!backgroundDataUrl && textItems.length === 0) {
        throw new Error('This page could not be rendered or text-extracted. Please try a text-based PDF or use a smaller file.');
      }

      const draftPage = pageStateRef.current.get(pageNumber);
      if (draftPage) snapshot.objects = draftPage.objects;
      pageCacheRef.current.set(pageNumber, snapshot);


      await Promise.race([
        restoreSnapshot(snapshot),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('restoreSnapshot timeout after 15s')), 15000)
        )
      ]);



    } catch (error) {
      console.error(`Error loading page ${pageNumber}:`, error);
      setError(`Failed to load page ${pageNumber}. ${error?.message || 'Please try another file.'}`);
      setLoading(false);
    }
  };

  const loadPage = async (pageNumber) => {
    if (!pdfDocRef.current) return;
    setError(null);
    setLoadingMessage(`Loading page ${pageNumber}...`);


    try {
      await loadPageFromPdf(pageNumber);

    } catch (err) {
      console.error(`[DEBUG] loadPage: loadPageFromPdf threw error:`, err);
      throw err;
    }

    const snapshot = pageCacheRef.current.get(pageNumber);
    if (snapshot) {
      const history = historyRef.current.get(pageNumber) || { stack: [], index: -1 };
      if (history.stack.length === 0) {
        history.stack = [extractCanvasSnapshot(fabricCanvasRef.current, pageNumber, snapshot)];
        history.index = 0;
        historyRef.current.set(pageNumber, history);
      }
    }

    setLoading(false);
  };

  const persistCurrentPage = () => {
    const currentPage = currentPageRef.current;
    const snapshot = getCurrentPageSerialized();
    if (!snapshot) return;
    pageStateRef.current.set(currentPage, snapshot);
    pageCacheRef.current.set(currentPage, snapshot);
    pushHistory();
  };

  // The canvas instance should be initialized once for the modal lifetime.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!canvasRef.current || fabricCanvasRef.current) return undefined;

    const canvas = new FabricCanvas(canvasRef.current, {
      selection: true,
      preserveObjectStacking: true,
      stopContextMenu: true,
      fireRightClick: false,
      enableRetinaScaling: true,
      backgroundColor: '#ffffff'
    });

    fabricCanvasRef.current = canvas;

    const handleSelectionUpdate = () => actionsRef.current.syncSelection();
    const handleCanvasMutation = event => {
      if (isLoadingPageRef.current || suppressHistoryRef.current) return;
      const target = event?.target || canvas.getActiveObject();
      if (!target || target.source === 'mask') return;
      const objects = target.type === 'activeselection' || target.type === 'activeSelection' ? target.getObjects() : [target];
      objects.forEach(object => {
        object.modified = true;
        if (object.source === 'pdf') { object.set('opacity', object.contentOpacity ?? 1); actionsRef.current.addOriginalMasks(object); }
      });
      actionsRef.current.pushHistory();
      actionsRef.current.syncSelection();
    };

    canvas.on('selection:created', handleSelectionUpdate);
    canvas.on('selection:updated', handleSelectionUpdate);
    canvas.on('selection:cleared', () => {
      setSelectedType(null);
    });
    canvas.on('object:modified', handleCanvasMutation);
    canvas.on('object:added', event => {
      if (TEXT_TYPES.has(event.target?.type)) event.target.hiddenTextareaContainer = canvasRef.current?.closest('dialog');
      handleCanvasMutation(event);
    });
    canvas.on('object:removed', handleCanvasMutation);
    canvas.on('text:changed', handleCanvasMutation);
    canvas.on('text:editing:entered', ({target}) => {
      if (target.source === 'pdf') { target.set('opacity',target.contentOpacity ?? 1); actionsRef.current.addOriginalMasks(target); canvas.requestRenderAll(); }
    });
    canvas.on('text:editing:exited', ({target}) => {
      if (target.source === 'pdf' && !target.modified) { target.set('opacity',0); canvas.getObjects().filter(o=>o.maskFor===target.id).forEach(o=>canvas.remove(o)); canvas.requestRenderAll(); }
    });

    return () => {
      if (draftTimerRef.current && draftIdRef.current && hasChangesRef.current) {
        saveDraft({key:draftIdRef.current,file,pages:Array.from(pageStateRef.current.values()).map(({backgroundDataUrl,...page})=>page)}).catch(()=>{});
      }
      clearTimeout(draftTimerRef.current);
      canvas.dispose();
      fabricCanvasRef.current = null;
    };
  }, []);

  // Load the selected file once and bootstrap page state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    let cancelled = false;

    const initPdf = async () => {
      if (!file) return;
      try {
        setLoading(true);
        setError(null);
        setLoadingMessage('Reading PDF...');


        const arrayBuffer = await file.arrayBuffer();
        if (cancelled) return;
        fileBufferRef.current = arrayBuffer.slice(0);
        await document.fonts.ready;
        await Promise.all(['400 16px "Noto Sans"','bold 16px "Noto Sans"','italic 16px "Noto Sans"','bold italic 16px "Noto Sans"'].map(font=>document.fonts.load(font)));
        draftIdRef.current = await draftKey(file);
        const recovered = await loadDraft(draftIdRef.current).catch(()=>null);


        if (loadingTaskRef.current?.destroy) {
          try {
            loadingTaskRef.current.destroy();
          } catch (e) {
            // no-op
          }
        }


        const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer.slice(0), ...pdfOptions });
        loadingTaskRef.current = loadingTask;
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;


        pdfDocRef.current = pdfDoc;
        pageCacheRef.current = new Map();
        pageStateRef.current = new Map();
        historyRef.current = new Map();
        setNumPages(pdfDoc.numPages);
        currentPageRef.current = 1;
        setCurrentPage(1);
        if (recovered?.pages) {
          pageStateRef.current = new Map(recovered.pages.map(page=>[page.pageNumber,page]));
          hasChangesRef.current = true;
          setDraftStatus('Recovered your saved draft');
        }

        await loadPage(1);
      } catch (pdfError) {
        console.error('PDF init error:', pdfError);
        if (!cancelled) {
          setError(`Failed to load the PDF. ${pdfError?.message || 'Please try another file.'}`);
          setLoading(false);
        }
      }
    };

    initPdf();

    return () => {
      cancelled = true;
      loadingTaskRef.current?.destroy();
    };
  }, [file]);

  // Reload canvas content only when the current page changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pdfDocRef.current) return undefined;

    let cancelled = false;
    const syncPage = async () => {
      if (pageStateRef.current.has(currentPage)) {
        await restoreSnapshot(pageStateRef.current.get(currentPage));
        return;
      }
      if (pageCacheRef.current.has(currentPage)) {
        await restoreSnapshot(pageCacheRef.current.get(currentPage));
        return;
      }
      if (!cancelled) {
        await loadPage(currentPage);
      }
    };

    syncPage();

    return () => {
      cancelled = true;
    };
  }, [currentPage]);

  const handlePageChange = (nextPage) => {
    if (!pdfDocRef.current) return;
    if (nextPage < 1 || nextPage > numPages) return;
    persistCurrentPage();
    if (loading || saving) return;
    setLoading(true);
    isLoadingPageRef.current = true;
    currentPageRef.current = nextPage;
    setCurrentPage(nextPage);
  };

  const addText = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const object = new FabricTextbox('Edit text', {
      left: Math.max(40, canvas.getWidth() / 4),
      top: Math.max(40, canvas.getHeight() / 4),
      width: 200,
      fontSize: 18,
      fontFamily: 'Helvetica',
      fill: '#111827',
      fontWeight: 'normal',
      fontStyle: 'normal',
      underline: false,
      textAlign: 'left',
      editable: true,
      source: 'new',
      modified: true
    });

    object.id = `new-text-${Date.now()}`;
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    syncSelection();
    pushHistory();
  };

  const addShape = (shapeType) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    let object = null;
    if (shapeType === 'rect') {
      object = new FabricRect({
        left: Math.max(40, canvas.getWidth() / 4),
        top: Math.max(40, canvas.getHeight() / 4),
        width: 160,
        height: 90,
        fill: 'rgba(59, 130, 246, 0.2)',
        stroke: '#2563eb',
        strokeWidth: 2,
        source: 'new',
        modified: true
      });
    } else if (shapeType === 'circle') {
      object = new FabricCircle({
        left: Math.max(40, canvas.getWidth() / 4),
        top: Math.max(40, canvas.getHeight() / 4),
        radius: 50,
        fill: 'rgba(245, 158, 11, 0.2)',
        stroke: '#d97706',
        strokeWidth: 2,
        source: 'new',
        modified: true
      });
    } else if (shapeType === 'line') {
      object = new FabricLine([0, 0, 180, 0], {
        left: Math.max(40, canvas.getWidth() / 4),
        top: Math.max(40, canvas.getHeight() / 4),
        stroke: '#111827',
        strokeWidth: 3,
        source: 'new',
        modified: true
      });
    } else if (shapeType === 'path') {
      object = new FabricPath('M 0 0 L 120 0 L 120 120 Z', {
        left: Math.max(40, canvas.getWidth() / 4),
        top: Math.max(40, canvas.getHeight() / 4),
        fill: 'rgba(16, 185, 129, 0.2)',
        stroke: '#059669',
        strokeWidth: 2,
        source: 'new',
        modified: true
      });
    }

    if (!object) return;
    object.id = `new-${shapeType}-${Date.now()}`;
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    syncSelection();
    pushHistory();
  };

  const handleImageUpload = async (event) => {
    const uploadedFile = event.target.files?.[0];
    if (!uploadedFile) return;
    if(!['image/png','image/jpeg'].includes(uploadedFile.type)||uploadedFile.size>8*1024*1024){setSaveError('Choose a PNG or JPG image up to 8 MB.');return;}

    const reader = new FileReader();
    reader.onload = async (loadEvent) => {
      try {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const src = loadEvent.target.result;
        const image = await createCanvasImage(src);
        if (!image) return;

        const maxWidth = Math.min(240, canvas.getWidth() * 0.4);
        const maxHeight = Math.min(240, canvas.getHeight() * 0.4);
        const scale = Math.min(maxWidth / (image.width || 1), maxHeight / (image.height || 1), 1);

        image.set({
          left: Math.max(40, canvas.getWidth() / 4),
          top: Math.max(40, canvas.getHeight() / 4),
          scaleX: scale,
          scaleY: scale,
          source: 'new',
          sourceUrl: src,
          modified: true
        });

        image.id = `new-image-${Date.now()}`;
        image.originalWidth = image.width || 0;
        image.originalHeight = image.height || 0;
        canvas.add(image);
        canvas.setActiveObject(image);
        canvas.requestRenderAll();
        syncSelection();
        pushHistory();
      } catch (uploadError) {
        console.error('Image upload error:', uploadError);
      }
    };

    reader.readAsDataURL(uploadedFile);
    event.target.value = '';
  };

  const deleteSelected = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const activeObject = canvas.getActiveObject();
    if (!activeObject) return;

    if (['activeSelection','activeselection'].includes(activeObject.type)) {
      activeObject.getObjects().forEach((object) => {
        if (object.source === 'pdf') {
          addOriginalMasks(object);
          object.set({ deleted: true, visible: false, evented: false, modified: true });
        } else {
          canvas.remove(object);
        }
      });
      canvas.discardActiveObject();
      canvas.requestRenderAll();
      pushHistory();
      syncSelection();
      return;
    }

    if (activeObject.source === 'pdf') {
      addOriginalMasks(activeObject);
      activeObject.set({ deleted: true, visible: false, evented: false, modified: true });
      canvas.discardActiveObject();
      canvas.requestRenderAll();
      pushHistory();
      syncSelection();
      return;
    }

    canvas.remove(activeObject);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    pushHistory();
    syncSelection();
  };

  const applyTextStyle = (updates) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const activeObject = canvas.getActiveObject();
    if (!activeObject || !TEXT_TYPES.has(activeObject.type)) return;

    if (activeObject.isEditing && activeObject.selectionStart !== activeObject.selectionEnd && !updates.textAlign) activeObject.setSelectionStyles(updates);
    else {
      activeObject.set(updates);
      for (const line of Object.values(activeObject.styles || {})) for (const style of Object.values(line)) for (const key of Object.keys(updates)) delete style[key];
    }
    activeObject.modified = true;
    if(activeObject.source === 'pdf') { activeObject.set('opacity',activeObject.contentOpacity ?? 1); addOriginalMasks(activeObject); }
    activeObject.initDimensions(); activeObject.setCoords();
    canvas.requestRenderAll();
    syncSelection();
    pushHistory();
  };

  const handleUndo = async () => {
    const currentPage = currentPageRef.current;
    const history = historyRef.current.get(currentPage);
    if (!history || history.index <= 0) return;

    hasChangesRef.current = true;
    history.index -= 1;
    historyRef.current.set(currentPage, history);
    await restoreSnapshot(history.stack[history.index]);
    pageStateRef.current.set(currentPage, history.stack[history.index]);
    scheduleDraft();
  };

  const handleRedo = async () => {
    const currentPage = currentPageRef.current;
    const history = historyRef.current.get(currentPage);
    if (!history || history.index >= history.stack.length - 1) return;

    hasChangesRef.current = true;
    history.index += 1;
    historyRef.current.set(currentPage, history);
    await restoreSnapshot(history.stack[history.index]);
    pageStateRef.current.set(currentPage, history.stack[history.index]);
    scheduleDraft();
  };

  const handleSave = async () => {
    if (isLoadingPageRef.current || saving) return;
    const currentPage = currentPageRef.current;
    const snapshot = getCurrentPageSerialized();
    if (snapshot) {
      pageStateRef.current.set(currentPage, snapshot);
      pageCacheRef.current.set(currentPage, snapshot);
    }

    setSaving(true);
    try {
      const pages = [];
      for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
        const saved = pageStateRef.current.get(pageNumber) || pageCacheRef.current.get(pageNumber);
        if (saved) {
          pages.push(saved);
        }
      }

      setSaveError(null);
      const invalid = pages.some(page => page.objects.some(object => !object.deleted && (object.source !== 'pdf' || object.modified) && object.top + object.height * object.scaleY > page.pageHeight + 2));
      if (invalid) throw new Error('Some edited content extends below the page. Move or resize it before saving.');
      clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
      if (draftIdRef.current && hasChangesRef.current) {
        await saveDraft({key:draftIdRef.current,file,pages:pages.map(({backgroundDataUrl,...page})=>page)}).catch(()=>{});
      }
      await onSave({
        pages: pages.map(({backgroundDataUrl,...page})=>({...page,objects:page.objects.filter(object=>object.source !== 'pdf' || object.modified || object.deleted)})).filter(page=>page.objects.length),
        currentPage,
        totalPages: numPages,
        sourceFileName: file?.name || 'document.pdf'
      });
      hasChangesRef.current = false;
      clearTimeout(draftTimerRef.current);
      if(draftIdRef.current)await deleteDraft(draftIdRef.current).catch(()=>{});
    } catch(error) { setSaveError(error.message || 'Could not save your edits');
    } finally {
      setSaving(false);
    }
  };

  const addOriginalMasks = object => {
    const canvas=fabricCanvasRef.current;
    if(!canvas || object.source !== 'pdf')return;
    const previous=suppressHistoryRef.current;suppressHistoryRef.current=true;
    try {
      if(canvas.getObjects().some(o=>o.maskFor===object.id))return;
      const regions=object.originalRegions || [{left:object.originalLeft,top:object.originalTop,width:object.originalWidth,height:object.originalHeight}];
      for(const region of regions){
        const mask=new FabricRect({...region,fill:'#ffffff',strokeWidth:0,selectable:false,evented:false,source:'mask'});
        mask.maskFor=object.id;canvas.add(mask);canvas.sendObjectToBack(mask);
      }
    } finally {suppressHistoryRef.current=previous;}
  };
  actionsRef.current={pushHistory,syncSelection,addOriginalMasks,handleUndo,handleRedo,deleteSelected,handleSave,applyTextStyle};
  useEffect(()=>{
    const onKey=event=>{
      const canvas=fabricCanvasRef.current;
      if(!canvas||isLoadingPageRef.current)return;
      const object=canvas.getActiveObject();
      const modifier=event.ctrlKey||event.metaKey;
      if (modifier && ['b','i','u'].includes(event.key.toLowerCase()) && object && TEXT_TYPES.has(object.type)) {
        event.preventDefault();
        const current=object.isEditing?object.getSelectionStyles(object.selectionStart,object.selectionStart+1,true)[0]||object:object;
        const updates=event.key.toLowerCase()==='b'?{fontWeight:current.fontWeight==='bold'?'normal':'bold'}:event.key.toLowerCase()==='i'?{fontStyle:current.fontStyle==='italic'?'normal':'italic'}:{underline:!current.underline};
        actionsRef.current.applyTextStyle(updates);
      }
      else if(modifier && event.key.toLowerCase()==='s'){event.preventDefault();actionsRef.current.handleSave();}
      else if(!object?.isEditing && modifier && event.key.toLowerCase()==='z'){event.preventDefault();actionsRef.current[event.shiftKey?'handleRedo':'handleUndo']();}
      else if(!object?.isEditing && modifier && event.key.toLowerCase()==='y'){event.preventDefault();actionsRef.current.handleRedo();}
      else if(!object?.isEditing && ['Delete','Backspace'].includes(event.key) && !['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName)){event.preventDefault();actionsRef.current.deleteSelected();}
    };
    const beforeUnload=event=>{if(hasChangesRef.current){event.preventDefault();event.returnValue='';}};
    window.addEventListener('keydown',onKey);window.addEventListener('beforeunload',beforeUnload);
    return()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('beforeunload',beforeUnload);};
  },[]);
  useEffect(()=>{
    const canvas=fabricCanvasRef.current;const page=pageCacheRef.current.get(currentPage);
    if(canvas&&page&&!loading){canvas.setDimensions({width:page.pageWidth*zoom,height:page.pageHeight*zoom});canvas.setZoom(zoom);canvas.requestRenderAll();}
  },[zoom,currentPage,loading]);

  const activeObject = fabricCanvasRef.current?.getActiveObject();
  const canEditText = Boolean(activeObject && TEXT_TYPES.has(activeObject.type));
  const canLayer = Boolean(activeObject && activeObject.type !== 'activeSelection');

  return (
    <Modal label="PDF Editor" onClose={onCancel} busy={saving} className="canvas-editor bg-slate-950/80 backdrop-blur-sm p-2 sm:p-4">
      <div className="mx-auto flex h-full w-full max-w-[1600px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
                <FiType />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900">PDF Editor</h3>
                <p className="text-sm text-slate-600">Double-click text to edit.<span className="hidden sm:inline"> Ctrl/Cmd+S saves your work.</span></p>
              </div>
            </div>
          </div>

          <div className="editor-header-actions flex flex-wrap items-center gap-2">
            <button aria-label="Undo" onClick={handleUndo} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
              <FiRotateCcw /><span className="hidden sm:inline">Undo</span>
            </button>
            <button aria-label="Redo" onClick={handleRedo} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
              <FiRotateCw /><span className="hidden sm:inline">Redo</span>
            </button>
            <button onClick={handleSave} disabled={saving || loading} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
              <FiSave /> {saving ? 'Saving...' : 'Save & Download'}
            </button>
            <button aria-label="Close" onClick={onCancel} disabled={saving} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              <FiX /><span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          <aside className="flex w-full flex-col gap-4 border-b border-slate-200 bg-slate-50 p-4 lg:w-80 lg:border-b-0 lg:border-r overflow-y-auto max-h-[40vh] lg:max-h-none">
            <div>
              <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Tools</h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
                <button onClick={addText} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <FiType /> Text
                </button>
                <button onClick={() => addShape('rect')} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <FiSquare /> Rect
                </button>
                <button onClick={() => addShape('circle')} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <FiCircle /> Circle
                </button>
                <button onClick={() => addShape('line')} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <FiMinus /> Line
                </button>
                <button onClick={() => addShape('path')} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <FiMoreHorizontal /> Path
                </button>
                <button onClick={() => imageInputRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <FiImage /> Image
                </button>
                <button onClick={deleteSelected} className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100 lg:col-span-2">
                  <FiTrash2 /> Delete
                </button>
              </div>
            </div>

            {canLayer && (
              <div>
                <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Layer Order</h4>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      const canvas = fabricCanvasRef.current;
                      const object = canvas?.getActiveObject();
                      if (!canvas || !object) return;
                      if (typeof canvas.bringObjectForward === 'function') {
                        canvas.bringObjectForward(object);
                      } else if (typeof canvas.bringForward === 'function') {
                        canvas.bringForward(object);
                      } else if (typeof object.bringForward === 'function') {
                        object.bringForward();
                      }
                      canvas.requestRenderAll();
                      pushHistory();
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <FiArrowUp /> Forward
                  </button>
                  <button
                    onClick={() => {
                      const canvas = fabricCanvasRef.current;
                      const object = canvas?.getActiveObject();
                      if (!canvas || !object) return;
                      if (typeof canvas.sendObjectBackwards === 'function') {
                        canvas.sendObjectBackwards(object);
                      } else if (typeof canvas.sendBackwards === 'function') {
                        canvas.sendBackwards(object);
                      } else if (typeof object.sendBackwards === 'function') {
                        object.sendBackwards();
                      }
                      canvas.requestRenderAll();
                      pushHistory();
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <FiArrowDown /> Backward
                  </button>
                </div>
              </div>
            )}

            <div className="editor-page-navigation">
              <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Page</h4>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3">
                <button onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage <= 1 || loading || saving} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">
                  <FiChevronLeft /> Prev
                </button>
                <span className="text-sm font-medium text-slate-700">{currentPage} / {numPages || 0}</span>
                <button onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage >= numPages || loading || saving} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">
                  Next <FiChevronRight />
                </button>
              </div>
            </div>

            {canEditText && (
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Text Properties</h4>
                <div className="space-y-3">
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium text-slate-700">Size</span>
                    <input
                      type="range"
                      min="8"
                      max="72"
                      value={textStyle.fontSize}
                      onChange={(event) => {
                        const nextValue = Number(event.target.value);
                        setTextStyle((prev) => ({ ...prev, fontSize: nextValue }));
                        applyTextStyle({ fontSize: nextValue });
                      }}
                      className="w-full"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="mb-1 block font-medium text-slate-700">Font</span>
                    <select
                      value={textStyle.fontFamily}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        setTextStyle((prev) => ({ ...prev, fontFamily: nextValue }));
                        applyTextStyle({ fontFamily: nextValue });
                      }}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                    >
                      {FONT_FAMILIES.map((family) => (
                        <option key={family.value} value={family.value}>{family.label}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-sm">
                    <span className="mb-1 block font-medium text-slate-700">Color</span>
                    <input
                      type="color"
                      value={textStyle.fill}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        setTextStyle((prev) => ({ ...prev, fill: nextValue }));
                        applyTextStyle({ fill: nextValue });
                      }}
                      className="h-10 w-full rounded-lg border border-slate-200"
                    />
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        const nextValue = textStyle.fontWeight === 'bold' ? 'normal' : 'bold';
                        setTextStyle((prev) => ({ ...prev, fontWeight: nextValue }));
                        applyTextStyle({ fontWeight: nextValue });
                      }}
                      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${textStyle.fontWeight === 'bold' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-700'}`}
                    >
                      <FiBold /> Bold
                    </button>
                    <button
                      onClick={() => {
                        const nextValue = textStyle.fontStyle === 'italic' ? 'normal' : 'italic';
                        setTextStyle((prev) => ({ ...prev, fontStyle: nextValue }));
                        applyTextStyle({ fontStyle: nextValue });
                      }}
                      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${textStyle.fontStyle === 'italic' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-700'}`}
                    >
                      <FiItalic /> Italic
                    </button>
                    <button
                      onClick={() => {
                        const nextValue = !textStyle.underline;
                        setTextStyle((prev) => ({ ...prev, underline: nextValue }));
                        applyTextStyle({ underline: nextValue });
                      }}
                      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${textStyle.underline ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-700'}`}
                    >
                      <FiUnderline /> Underline
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setTextStyle((prev) => ({ ...prev, textAlign: 'left' }));
                        applyTextStyle({ textAlign: 'left' });
                      }}
                      className={`flex-1 rounded-lg border px-3 py-2 text-sm ${textStyle.textAlign === 'left' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-700'}`}
                    >
                      <FiAlignLeft /><span className="sr-only">Align left</span>
                    </button>
                    <button
                      onClick={() => {
                        setTextStyle((prev) => ({ ...prev, textAlign: 'center' }));
                        applyTextStyle({ textAlign: 'center' });
                      }}
                      className={`flex-1 rounded-lg border px-3 py-2 text-sm ${textStyle.textAlign === 'center' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-700'}`}
                    >
                      <FiAlignCenter /><span className="sr-only">Align center</span>
                    </button>
                    <button
                      onClick={() => {
                        setTextStyle((prev) => ({ ...prev, textAlign: 'right' }));
                        applyTextStyle({ textAlign: 'right' });
                      }}
                      className={`flex-1 rounded-lg border px-3 py-2 text-sm ${textStyle.textAlign === 'right' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-700'}`}
                    >
                      <FiAlignRight /><span className="sr-only">Align right</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Document</h4>
              <div className="space-y-2 text-sm text-slate-600">
                <p>Pages: {numPages}</p>
                <p>Active item: {selectedType || 'None'}</p>
                <p role="status">{draftStatus}</p>
                <p className="text-xs">Edits use Noto Sans. Complex layouts may need adjustment; preview the exported file.</p>
                <label className="block">Zoom <select value={zoom} onChange={e=>setZoom(Number(e.target.value))}>{[.5,.75,1,1.25,1.5,2].map(value=><option key={value} value={value}>{Math.round(value*100)}%</option>)}</select></label>
                {saveError && <p role="alert" className="text-red-700">{saveError}</p>}
              </div>
            </div>
          </aside>

          <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-slate-100">
            <div className="flex-1 overflow-auto p-4">
              {error ? (
                <div className="mx-auto flex max-w-xl flex-col items-center rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
                  <p className="text-lg font-semibold text-red-700">Unable to load PDF</p>
                  <p className="mt-2 text-sm text-red-600">{error}</p>
                  <button onClick={onCancel} className="mt-6 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
                    Return
                  </button>
                </div>
              ) : (
                <div className="flex justify-center">
                  <div className="relative overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
                    <canvas ref={canvasRef} className="block" />

                    {loading && (
                      <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/80 backdrop-blur-sm">
                        <div className="rounded-2xl bg-white px-6 py-8 text-center shadow-lg">
                          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" />
                          <p className="text-sm font-medium text-slate-700">{loadingMessage}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={handleImageUpload}
      />
    </Modal>
  );
};

export default PdfEditorCanvas;
