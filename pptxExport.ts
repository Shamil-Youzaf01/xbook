import pptxgen from 'pptxgenjs';
import type { Page } from 'playwright-core';

type Box = { x: number; y: number; w: number; h: number };
type Colour = { color: string; transparency: number };
type Point = { x: number; y: number };
type TextRun = { text: string; fontFace: string; fontSize: number; bold: boolean; italic: boolean; underline: boolean; color: string; charSpacing: number };
type TextLine = Box & { runs: TextRun[] };
type Surface = { points: Point[]; fill: Colour };
type Rule = Box & { color: string; width: number };
type Picture = Box & { id: string; src: string; alt: string };
type Sheet = { width: number; height: number; text: TextLine[]; surfaces: Surface[]; rules: Rule[]; pictures: Picture[] };
export type DocumentImageAssets = Map<string, { contentType: string; body: Buffer }>;

/** Read the print layout so invoices and letters share one source of positioning and pagination. */
export async function editableDocumentLayout(page: Page): Promise<Sheet[]> {
  const readLayout = () => {
    const sheets: Sheet[] = [];
    let assetId = 0;
    const colour = (value: string, opacity = 1): Colour | null => {
      const parts = value.match(/^rgba?\(([^)]+)\)/)?.[1].match(/[\d.]+/g)?.map(Number);
      if (!parts || parts.length < 3) return null;
      const alpha = Math.max(0, Math.min(1, (parts[3] ?? 1) * opacity));
      if (alpha <= 0) return null;
      return { color: parts.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join(''), transparency: (1 - alpha) * 100 };
    };
    const rectangle = (x: number, y: number, w: number, h: number): Point[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
    const clip = (polygon: Point[], axis: 'x' | 'y', value: number, keepGreater: boolean): Point[] => {
      const result: Point[] = [];
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i], b = polygon[(i + 1) % polygon.length];
        const insideA = keepGreater ? a[axis] >= value : a[axis] <= value;
        const insideB = keepGreater ? b[axis] >= value : b[axis] <= value;
        if (insideA) result.push(a);
        if (insideA !== insideB) {
          const ratio = (value - a[axis]) / (b[axis] - a[axis]);
          result.push({ x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio });
        }
      }
      return result;
    };
    for (const sheet of document.querySelectorAll<HTMLElement>('.invoice-sheet')) {
      if (sheet.closest('.no-print')) continue;
      const origin = sheet.getBoundingClientRect();
      const output: Sheet = { width: origin.width, height: origin.height, text: [], surfaces: [], rules: [], pictures: [] };
      const box = (rect: DOMRect): Box => ({ x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height });
      const ruleKeys = new Set<string>();
      for (const element of [sheet, ...sheet.querySelectorAll<HTMLElement>('*')]) {
        const style = getComputedStyle(element), rect = box(element.getBoundingClientRect());
        if (!rect.w || !rect.h || style.display === 'none' || style.visibility === 'hidden' || element.closest('svg') || Number(style.opacity) === 0) continue;
        let polygon = rectangle(rect.x, rect.y, rect.w, rect.h);
        if (style.backgroundClip === 'content-box') {
          const top = parseFloat(style.paddingTop), left = parseFloat(style.paddingLeft);
          polygon = rectangle(rect.x + left, rect.y + top, rect.w - left - parseFloat(style.paddingRight), rect.h - top - parseFloat(style.paddingBottom));
        }
        if (style.clipPath.startsWith('polygon(')) {
          const flipY = style.transform.startsWith('matrix(') && Number(style.transform.slice(7, -1).split(',')[3]) < 0;
          polygon = style.clipPath.slice(8, -1).split(',').map(pair => {
            const [x, y] = pair.trim().split(/\s+/).map(parseFloat);
            return { x: rect.x + rect.w * x / 100, y: rect.y + rect.h * (flipY ? 100 - y : y) / 100 };
          });
        }
        for (let ancestor: Element | null = element.parentElement; ancestor && ancestor !== sheet.parentElement; ancestor = ancestor.parentElement) {
          if (ancestor !== sheet && !['hidden', 'clip'].includes(getComputedStyle(ancestor).overflow)) continue;
          const bounds = box(ancestor.getBoundingClientRect());
          polygon = clip(clip(clip(clip(polygon, 'x', bounds.x, true), 'x', bounds.x + bounds.w, false), 'y', bounds.y, true), 'y', bounds.y + bounds.h, false);
        }
        const solid = colour(style.backgroundColor, Number(style.opacity));
        if (solid && polygon.length >= 3) output.surfaces.push({ points: polygon, fill: solid });
        if (style.backgroundImage.startsWith('linear-gradient(') && polygon.length >= 3) {
          const angle = Number(style.backgroundImage.match(/linear-gradient\(([-\d.]+)deg/)?.[1] || 180) * Math.PI / 180;
          const dx = Math.sin(angle), dy = -Math.cos(angle);
          const stops = [...style.backgroundImage.matchAll(/rgba?\([^)]+\)(?:\s+([\d.]+)%)?/g)].map((match, index, values) => ({
            position: match[1] ? Number(match[1]) / 100 : index / Math.max(1, values.length - 1), fill: colour(match[0], Number(style.opacity))!,
          }));
          if (stops.length >= 2) {
            const projections = rectangle(rect.x, rect.y, rect.w, rect.h).map(p => p.x * dx + p.y * dy);
            const start = Math.min(...projections), distance = Math.max(...projections) - start;
            const boundaries = [...new Set([0, 1, ...stops.map(s => s.position), ...Array.from({ length: 48 }, (_, i) => i / 48)])].sort((a, b) => a - b);
            for (let i = 0; i < boundaries.length - 1; i++) {
              const lo = boundaries[i], hi = boundaries[i + 1], middle = (lo + hi) / 2;
              const right = stops.findIndex(s => s.position > middle);
              const a = stops[Math.max(0, right < 0 ? stops.length - 1 : right - 1)], b = stops[right < 0 ? stops.length - 1 : right];
              const ratio = a === b ? 0 : Math.max(0, Math.min(1, (middle - a.position) / (b.position - a.position)));
              const rgb = [0, 2, 4].map(offset => Math.round(parseInt(a.fill.color.slice(offset, offset + 2), 16) * (1 - ratio) + parseInt(b.fill.color.slice(offset, offset + 2), 16) * ratio).toString(16).padStart(2, '0')).join('');
              const projected = polygon.map(p => ({ x: p.x * dx + p.y * dy, y: -p.x * dy + p.y * dx }));
              const band = clip(clip(projected, 'x', start + distance * lo - .5, true), 'x', start + distance * hi + .5, false).map(p => ({ x: p.x * dx - p.y * dy, y: p.x * dy + p.y * dx }));
              if (band.length >= 3) output.surfaces.push({ points: band, fill: { color: rgb, transparency: a.fill.transparency * (1 - ratio) + b.fill.transparency * ratio } });
            }
          }
        }
        for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
          const width = parseFloat(style[('border' + side + 'Width') as keyof CSSStyleDeclaration] as string);
          const fill = colour(style[('border' + side + 'Color') as keyof CSSStyleDeclaration] as string);
          if (!width || !fill || style[('border' + side + 'Style') as keyof CSSStyleDeclaration] === 'none') continue;
          const horizontal = side === 'Top' || side === 'Bottom';
          const rule: Rule = { x: rect.x + (side === 'Right' ? rect.w : 0), y: rect.y + (side === 'Bottom' ? rect.h : 0), w: horizontal ? rect.w : 0, h: horizontal ? 0 : rect.h, width: width * .75, color: fill.color };
          const key = [rule.x, rule.y, rule.w, rule.h, rule.width].map(n => n.toFixed(2)).join(':') + rule.color;
          if (!ruleKeys.has(key)) { output.rules.push(rule); ruleKeys.add(key); }
        }
      }
      const owners = new Map<Element, number>();
      type Fragment = Box & TextRun;
      const lines = new Map<string, Fragment[]>();
      const canvas = document.createElement('canvas').getContext('2d')!;
      const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode as Text, parent = node.parentElement;
        if (!parent || !node.textContent || parent.closest('svg,script,style,.no-print')) continue;
        const style = getComputedStyle(parent);
        if (style.visibility !== 'visible' || Number(style.opacity) === 0) continue;
        let owner = parent;
        while (owner !== sheet && ['inline', 'contents'].includes(getComputedStyle(owner).display)) owner = owner.parentElement!;
        if (!owners.has(owner)) owners.set(owner, owners.size);
        let underline = false;
        for (let ancestor: Element | null = parent; ancestor && sheet.contains(ancestor); ancestor = ancestor.parentElement) underline ||= getComputedStyle(ancestor).textDecorationLine.includes('underline');
        const fontSize = parseFloat(style.fontSize), textColour = colour(style.color);
        let offset = 0;
        const fragments = new Map<string, Fragment>();
        for (const character of node.data) {
          const range = document.createRange(); range.setStart(node, offset); offset += character.length; range.setEnd(node, offset);
          const bounds = range.getBoundingClientRect();
          if (!bounds.width || !bounds.height || /[\r\n]/.test(character)) continue;
          const rect = box(bounds), key = owners.get(owner) + ':' + Math.round(rect.y * 2) / 2;
          const existing = fragments.get(key);
          const value = style.textTransform === 'uppercase' ? character.toUpperCase() : style.textTransform === 'lowercase' ? character.toLowerCase() : character;
          if (existing) { existing.text += value; existing.w = rect.x + rect.w - existing.x; }
          else fragments.set(key, { ...rect, text: value, fontFace: style.fontFamily.split(',')[0].replace(/["']/g, '').trim(), fontSize: fontSize * .75, bold: Number(style.fontWeight) >= 600 || style.fontWeight === 'bold', italic: style.fontStyle === 'italic', underline, color: textColour?.color || '000000', charSpacing: 0 });
        }
        for (const [key, fragment] of fragments) {
          canvas.font = (fragment.italic ? 'italic ' : '') + (fragment.bold ? 'bold ' : '') + fontSize + 'px ' + style.fontFamily;
          const natural = canvas.measureText(fragment.text).width;
          fragment.charSpacing = Math.abs(fragment.w - natural) > .15 ? (fragment.w - natural) * .75 / Math.max(1, Array.from(fragment.text).length - 1) : 0;
          const group = lines.get(key) || []; group.push(fragment); lines.set(key, group);
        }
      }
      for (const fragments of lines.values()) {
        fragments.sort((a, b) => a.x - b.x);
        if (!fragments.some(f => f.text.trim())) continue;
        const left = Math.min(...fragments.map(f => f.x)), top = Math.min(...fragments.map(f => f.y));
        const right = Math.max(...fragments.map(f => f.x + f.w));
        output.text.push({ x: left, y: top, w: right - left + 2, h: Math.max(...fragments.map(f => Math.max(f.h, f.fontSize / .75 * 1.25))) + 2, runs: fragments.map(({ text, fontFace, fontSize, bold, italic, underline, color, charSpacing }) => ({ text, fontFace, fontSize, bold, italic, underline, color, charSpacing })) });
      }
      // List markers are generated content rather than DOM text nodes.
      for (const item of sheet.querySelectorAll<HTMLElement>('li')) {
        const style = getComputedStyle(item); if (style.listStyleType === 'none') continue;
        const range = document.createRange(); range.selectNodeContents(item); const first = range.getClientRects()[0]; if (!first) continue;
        const bounds = box(item.getBoundingClientRect()), fontSize = parseFloat(style.fontSize);
        const number = Array.from(item.parentElement!.children).indexOf(item) + Number(item.parentElement!.getAttribute('start') || 1);
        output.text.push({ x: bounds.x - fontSize * 1.6, y: first.top - origin.top, w: fontSize * 1.4, h: fontSize * 1.3, runs: [{ text: style.listStyleType === 'decimal' ? number + '.' : '•', fontFace: 'Times New Roman', fontSize: fontSize * .75, bold: false, italic: false, underline: false, color: '000000', charSpacing: 0 }] });
      }
      for (const element of sheet.querySelectorAll<HTMLElement>('img,svg')) {
        const rect = box(element.getBoundingClientRect()); if (!rect.w || !rect.h) continue;
        const id = 'pptx-asset-' + assetId++; element.setAttribute('data-pptx-asset', id);
        let rendered = rect;
        if (element instanceof HTMLImageElement && getComputedStyle(element).objectFit === 'contain' && element.naturalWidth && element.naturalHeight) {
          const scale = Math.min(rect.w / element.naturalWidth, rect.h / element.naturalHeight);
          const w = element.naturalWidth * scale, h = element.naturalHeight * scale;
          rendered = { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h };
        }
        output.pictures.push({ ...rendered, id, src: element instanceof HTMLImageElement ? element.src : '', alt: element.getAttribute('alt') || 'Company logo' });
      }
      sheets.push(output);
    }
    return sheets;
  };
  // tsx inserts a keepNames helper into nested functions; include it in the browser scope.
  return page.evaluate('(() => { const __name = fn => fn; return (' + readLayout.toString() + ')(); })()');
}

/** Only uploaded artwork and logos remain images; text and borders are native objects. */
export async function createEditablePowerPoint(page: Page, imageAssets: DocumentImageAssets): Promise<Buffer> {
  const sheets = await editableDocumentLayout(page);
  if (!sheets.length) throw new Error('No document pages found.');
  const presentation = new pptxgen();
  presentation.defineLayout({ name: 'A4', width: 210 / 25.4, height: 297 / 25.4 });
  presentation.layout = 'A4';
  presentation.author = 'Xbook';
  presentation.title = 'Export document';
  presentation.subject = 'Editable export document';
  presentation.theme = { headFontFace: 'Times New Roman', bodyFontFace: 'Times New Roman' };
  for (const [index, sheet] of sheets.entries()) {
    const slide = presentation.addSlide();
    const sx = (210 / 25.4) / sheet.width, sy = (297 / 25.4) / sheet.height;
    for (const surface of sheet.surfaces) {
      const x = Math.min(...surface.points.map(p => p.x)), y = Math.min(...surface.points.map(p => p.y));
      const w = Math.max(...surface.points.map(p => p.x)) - x, h = Math.max(...surface.points.map(p => p.y)) - y;
      if (w < .01 || h < .01) continue;
      // v4.0.1 implements custGeom but omits it from its published ShapeType declarations.
      slide.addShape('custGeom' as pptxgen.ShapeType, { x: x * sx, y: y * sy, w: w * sx, h: h * sy, points: [...surface.points.map(p => ({ x: (p.x - x) * sx, y: (p.y - y) * sy })), { close: true }], fill: surface.fill, line: { transparency: 100 }, objectName: 'Document background' });
    }
    for (const rule of sheet.rules) slide.addShape(presentation.ShapeType.line, { x: rule.x * sx, y: rule.y * sy, w: rule.w * sx, h: rule.h * sy, line: { color: rule.color, width: rule.width, beginArrowType: 'none', endArrowType: 'none' }, objectName: 'Editable border' });
    for (const picture of sheet.pictures) {
      const asset = imageAssets.get(picture.src);
      const image = asset && ['image/png', 'image/jpeg'].includes(asset.contentType) ? asset : { contentType: 'image/png', body: await page.locator('[data-pptx-asset="' + picture.id + '"]').screenshot({ type: 'png', omitBackground: true, animations: 'disabled' }) };
      slide.addImage({ data: image.contentType + ';base64,' + image.body.toString('base64'), x: picture.x * sx, y: picture.y * sy, w: picture.w * sx, h: picture.h * sy, altText: picture.alt, objectName: picture.alt });
    }
    for (const line of sheet.text) {
      const runs = line.runs.map(run => ({ text: run.text, options: { fontFace: run.fontFace, fontSize: run.fontSize, bold: run.bold, italic: run.italic, underline: run.underline ? { style: 'sng' as const } : undefined, color: run.color, charSpacing: run.charSpacing } }));
      slide.addText(runs, { x: line.x * sx, y: line.y * sy, w: line.w * sx, h: line.h * sy, margin: 0, paraSpaceBefore: 0, paraSpaceAfter: 0, valign: 'top', align: 'left', wrap: false, fit: 'none', fontFace: 'Times New Roman', fontSize: line.runs[0].fontSize, objectName: 'Text: ' + line.runs.map(r => r.text).join('').slice(0, 80) });
    }
    slide.addNotes('Editable document page ' + (index + 1) + '. Amounts are calculated in Xbook; editing PowerPoint text does not recalculate totals.');
  }
  return await presentation.write({ outputType: 'nodebuffer', compression: true }) as Buffer;
}
