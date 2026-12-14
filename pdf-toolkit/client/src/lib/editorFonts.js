// Families are keyed by source xref, never by a client supplied file or URL.
const familyName = name => name.replace(/^[A-Z]{6}\+/, '').replace(/bold|italic|oblique|regular|normal|[\s,-]|\d+$/gi,'').toLowerCase();
export const installSourceFonts = async fonts => {
  const installed = [];
  for (const [family, source] of Object.entries(fonts || {})) {
    if (!source.data) continue;
    const variants=Object.values(fonts).filter(font=>font.data && familyName(font.name)===familyName(source.name));
    for(const variant of variants) {
      try {
        const bytes = Uint8Array.from(atob(variant.data), c => c.charCodeAt(0));
        const face = new FontFace(family, bytes,{weight:variant.fontWeight||'normal',style:variant.fontStyle||'normal'});
        await face.load(); document.fonts.add(face); installed.push(face);
      } catch {
        if(variant===source)source.available = false;
      }
    }
  }
  return () => installed.forEach(face => document.fonts.delete(face));
};

export const sourceFontFamily = (key, fonts) => {
  const font = fonts?.[key];
  if (!font?.standard) return key || 'Noto Sans';
  if (/^Times/.test(font.standard)) return 'Times New Roman';
  if (/^Courier/.test(font.standard)) return 'Courier New';
  if (/^Helvetica/.test(font.standard)) return 'PDFSwift Helvetica';
  return font.standard;
};

// Keep the source key as the Fabric family. Aliases let standard fonts use the
// same metrics in the browser while the exporter selects the PDF's actual face.
export const installStandardAliases = async fonts => {
  const faces=[];
  for (const [key,font] of Object.entries(fonts || {})) {
    if (!font.standard || !/^(Helvetica|Times|Courier)/.test(font.standard)) continue;
    for(const [bold,italic] of [[false,false],[true,false],[false,true],[true,true]]) {
    const variant=bold?(italic?'BoldItalic':'Bold'):(italic?'Italic':'Regular');
    const localVariant=`${bold?' Bold':''}${italic?' Italic':''}`;
    const compatible=/^Times/.test(font.standard)?'Liberation Serif':'Liberation Mono';
    const source=/^Helvetica/.test(font.standard)
      ? `url("${process.env.PUBLIC_URL || ''}/pdfjs-assets/standard_fonts/LiberationSans-${variant}.ttf")`
      : `local("${sourceFontFamily(key,fonts)}${localVariant}"),local("${compatible}${localVariant}")`;
    try {const face=new FontFace(key,source,{weight:bold?'bold':'normal',style:italic?'italic':'normal'});await face.load();document.fonts.add(face);faces.push(face);}catch { /* Export still uses the exact PDF standard face. */ }
    }
  }
  return ()=>faces.forEach(face=>document.fonts.delete(face));
};
