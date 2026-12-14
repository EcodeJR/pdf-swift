const fs = require('fs').promises;
const path = require('path');
const { rgb, degrees, pushGraphicsState, popGraphicsState, concatTransformationMatrix } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');

const number = (value, fallback = 0) => {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n) || Math.abs(n) > 1000000) throw new Error('Invalid editor geometry');
  return n;
};
const color = (value, fallback = '#111827') => {
  if (value && typeof value === 'object') return rgb(...['r','g','b'].map(k => Math.max(0, Math.min(1, number(value[k])))));
  const hex = String(value || fallback).match(/^#([\da-f]{3}|[\da-f]{6})$/i);
  if (hex) {
    const s = hex[1].length === 3 ? hex[1].split('').map(c => c + c).join('') : hex[1];
    return rgb(...[0,2,4].map(i => parseInt(s.slice(i, i + 2), 16) / 255));
  }
  const components = String(value).match(/^rgba?\(([^)]+)\)$/i)?.[1].split(',').map(Number);
  return components?.length >= 3 ? rgb(...components.slice(0,3).map(n => Math.max(0, Math.min(1, n / 255)))) : color(fallback);
};
const alpha = value => {
  if (value === 'transparent' || value === 'none') return 0;
  const a = String(value).match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/i);
  return a ? Math.max(0, Math.min(1, Number(a[1]))) : 1;
};
const changed = item => item.source !== 'pdf' || item.modified || item.deleted || item.text !== item.originalText;
const inverseViewport = (data, height) => {
  const rs = number(data.renderScale, 1);
  if (rs <= 0) throw new Error('Invalid render scale');
  const m = data.viewportTransform || [rs, 0, 0, -rs, 0, height * rs];
  if (!Array.isArray(m) || m.length !== 6) throw new Error('Invalid viewport');
  const [a,b,c,d,e,f] = m.map(x => number(x));
  const det = a*d-b*c;
  if (Math.abs(det) < 1e-8) throw new Error('Invalid viewport');
  return (x,y) => ({ x: (d*(x-e)-c*(y-f))/det, y: (-b*(x-e)+a*(y-f))/det });
};
const fontsByDocument = new WeakMap();
const sourceFontsByDocument = new WeakMap();
const setSourceFonts = (doc, fonts) => sourceFontsByDocument.set(doc, fonts);
const getFont = async (doc, style = {}) => {
  doc.registerFontkit(fontkit);
  const bold = /bold/i.test(String(style.fontWeight)) || Number(style.fontWeight) >= 600;
  const italic = /italic|oblique/i.test(String(style.fontStyle));
  const variant = bold ? (italic ? 'BoldItalic' : 'Bold') : (italic ? 'Italic' : 'Regular');
  let cache = fontsByDocument.get(doc);
  if (!cache) { cache = new Map(); fontsByDocument.set(doc, cache); }
  if (/^PDFSwiftFont\d+$/.test(style.fontFamily || '')) {
    const sources = sourceFontsByDocument.get(doc);
    let source = sources?.[style.fontFamily];
    if (!source?.available) throw new Error('The original font is not reusable. Select a replacement font explicitly before exporting this text.');
    if (!source.standard && source.fontWeight && (bold !== (source.fontWeight === 'bold') || italic !== (source.fontStyle === 'italic'))) {
      const family = name => name.replace(/^[A-Z]{6}\+/, '').replace(/bold|italic|oblique|regular|normal|[\s,-]|\d+$/gi,'').toLowerCase();
      source = Object.values(sources).find(font => font.available && family(font.name) === family(source.name) && (font.fontWeight === 'bold') === bold && (font.fontStyle === 'italic') === italic);
      if (!source) throw new Error('The original font does not include this style. Select a replacement font explicitly to use this formatting.');
    }
    const key = style.fontFamily + variant;
    if (!cache.has(key)) {
      if (source.standard) {
        let name = source.standard;
        if (/^Helvetica/.test(name)) name = 'Helvetica' + (bold ? '-Bold' : '') + (italic ? (bold ? 'Oblique' : '-Oblique') : '');
        if (/^Times/.test(name)) name = bold ? (italic ? 'Times-BoldItalic' : 'Times-Bold') : (italic ? 'Times-Italic' : 'Times-Roman');
        if (/^Courier/.test(name)) name = 'Courier' + (bold ? '-Bold' : '') + (italic ? (bold ? 'Oblique' : '-Oblique') : '');
        cache.set(key, doc.embedFont(name));
      } else {
        cache.set(key, doc.embedFont(Buffer.from(source.data, 'base64'), {subset:true}));
      }
    }
    return cache.get(key);
  }
  if (!cache.has(variant)) cache.set(variant, doc.embedFont(await fs.readFile(path.join(__dirname, '../assets/fonts', `NotoSans-${variant}.ttf`)), { subset: true }));
  return cache.get(variant);
};
const characterSets = new WeakMap();
const validateGlyphs = (font, text) => {
  if(!characterSets.has(font))characterSets.set(font,new Set(font.getCharacterSet()));
  const set = characterSets.get(font);
  const missing = [...text].find(c => !set.has(c.codePointAt(0)) && !/[\n\r\t]/.test(c));
  if (missing) throw new Error(`The export font does not contain U+${missing.codePointAt(0).toString(16).toUpperCase()}. Please use a supported font or character.`);
};

// Drawing and deletion both use the inverse PDF.js viewport, including rotation and CropBox offsets.
const removalRegions = (pages, originalPages) => pages.flatMap(data => {
  const page = originalPages[number(data.pageNumber) - 1];
  if (!page) throw new Error('Invalid editor page');
  const point = inverseViewport(data, page.getHeight());
  return (data.objects || []).filter(i => i.source === 'pdf' && changed(i)).flatMap(item => {
    const regions = item.originalRegions || [{ left: item.originalLeft, top: item.originalTop, width: item.originalWidth, height: item.originalHeight }];
    return regions.map(r => {
      const corners = [[r.left,r.top],[number(r.left)+number(r.width),r.top],[r.left,number(r.top)+number(r.height)],[number(r.left)+number(r.width),number(r.top)+number(r.height)]].map(([x,y]) => point(number(x),number(y)));
      return { page: number(data.pageNumber)-1, rect: [Math.min(...corners.map(p=>p.x)),Math.min(...corners.map(p=>p.y)),Math.max(...corners.map(p=>p.x)),Math.max(...corners.map(p=>p.y))] };
    });
  });
});

const drawCanvasPageOverlay = async (page, data, doc) => {
  if (!Array.isArray(data.objects) || data.objects.length > 10000) throw new Error('Too many editor objects');
  const point = inverseViewport(data, page.getHeight());
  for (const item of data.objects) {
    if (!changed(item) || item.deleted || item.visible === false) continue;
    const angle = number(item.angle) * Math.PI / 180;
    const sx = number(item.scaleX, 1), sy = number(item.scaleY, 1);
    const left = number(item.left), top = number(item.top);
    const origin = point(left, top);
    const xaxis = point(left + Math.cos(angle)*sx, top + Math.sin(angle)*sx);
    const yaxis = point(left + Math.sin(angle)*sy, top - Math.cos(angle)*sy);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(xaxis.x-origin.x,xaxis.y-origin.y,yaxis.x-origin.x,yaxis.y-origin.y,origin.x,origin.y));
    try {
      const opacity = Math.max(0, Math.min(1, number(item.opacity, 1)));
      if (['text','textbox','i-text'].includes(item.type)) {
        const size = Math.max(1, number(item.fontSize, 16));
        const glyphs = item.glyphs;
        if (Array.isArray(glyphs) && glyphs.length > 100000) throw new Error('Too much text');
        if (Array.isArray(glyphs)) {
          for (const glyph of glyphs) {
            const style = { ...item, ...glyph.style };
            const font = await getFont(doc, style);
            const text = String(glyph.text || '');
            validateGlyphs(font, text);
            const fontSize = Math.max(1, number(style.fontSize, size));
            page.drawText(text, { x: number(glyph.x), y: -number(glyph.baseline), size: fontSize, font, color: color(style.fill), opacity });
            if (style.underline) page.drawLine({ start: {x:number(glyph.x),y:-number(glyph.baseline)-fontSize*.1}, end:{x:number(glyph.x)+number(glyph.width),y:-number(glyph.baseline)-fontSize*.1}, thickness:fontSize/16, color:color(style.fill), opacity });
          }
        } else {
          const font = await getFont(doc, item);
          const text = String(item.text || '');
          validateGlyphs(font, text);
          page.drawText(text, { x:0, y:-size, font, size, color:color(item.fill), lineHeight:size*number(item.lineHeight,1.16), maxWidth:Math.max(1,number(item.width,200)), opacity });
        }
      } else if (item.type === 'image') {
        const match = String(item.src || item.sourceUrl).match(/^data:image\/(png|jpeg|jpg);base64,([\s\S]+)$/);
        if (!match) throw new Error('Unsupported image');
        const image = await doc[match[1] === 'png' ? 'embedPng' : 'embedJpg'](Buffer.from(match[2], 'base64'));
        page.drawImage(image,{x:0,y:-number(item.height),width:number(item.width),height:number(item.height),opacity});
      } else {
        const common = { color: color(item.fill), opacity: opacity*alpha(item.fill), borderColor:item.stroke?color(item.stroke):undefined,
          borderOpacity:opacity, borderWidth:number(item.strokeWidth) };
        if(item.type === 'rect') page.drawRectangle({...common,x:0,y:-number(item.height),width:number(item.width),height:number(item.height)});
        else if(item.type === 'circle') { const r=number(item.radius); page.drawEllipse({...common,x:r,y:-r,xScale:r,yScale:r}); }
        else if(item.type === 'line') page.drawLine({start:{x:0,y:0},end:{x:number(item.width),y:-number(item.height)},thickness:number(item.strokeWidth,1),color:color(item.stroke),opacity});
        else if(item.type === 'path') {
          if(!Array.isArray(item.path)) throw new Error('Invalid path');
          const svg = item.path.map(segment=>segment.join(' ')).join(' ');
          page.drawSvgPath(svg,{...common,x:0,y:0});
        } else throw new Error('Unsupported editor object');
      }
    } finally { page.pushOperators(popGraphicsState()); }
  }
};
module.exports = { drawCanvasPageOverlay, removalRegions, getFont, setSourceFonts, changed, inverseViewport, color, validateGlyphs };
