import PptxGenJS from 'pptxgenjs';
import { formatDate } from '@/shared/lib/format-utils';
import type { BoardPackData } from './board-pack';

// Office files have their own print palette, independent of the screen theme.
const navy = '192E50', ink = '142940', muted = '455F76', teal = '007769', light = 'DAE6EF';
function clean(text: string) {
  return text.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
}
function short(text: string, length: number) {
  const chars = Array.from(clean(text).replace(/\s+/g, ' ').trim());
  return chars.length <= length ? chars.join('') : chars.slice(0, length - 1).join('') + '…';
}

/** A deck of editable text and shapes, with unabridged entries in the speaker notes. */
export async function presentation(pack: BoardPackData): Promise<ArrayBuffer> {
  const doc = new PptxGenJS();
  doc.layout = 'LAYOUT_WIDE';
  doc.author = 'Pippin';
  doc.title = 'Portfolio review';
  const date = formatDate(pack.today);
  const text = (slide: PptxGenJS.Slide, value: string, x: number, y: number, w: number, h: number,
    size: number, color: string, style: PptxGenJS.TextPropsOptions = {}) => {
    slide.addText(clean(value), { x, y, w, h, fontSize: size, color, margin: 0,
      fontFace: 'Arial', fit: 'shrink', valign: 'middle', ...style });
  };
  const cover = doc.addSlide();
  cover.background = { color: navy };
  cover.addShape(doc.ShapeType.rect, { x: 0, y: 0, w: 0.15, h: 7.5, fill: {color:'48DDC3'}, line: {transparency:100} });
  text(cover, 'PIPPIN    /    BOARD PACK', .72, .49, 8, .28, 13, '83EFDB', { bold: true, charSpacing: 2 });
  text(cover, date, 9.2, .49, 3.4, .28, 14, 'FFFFFF', { align: 'right' });
  text(cover, short(pack.name, 110), .72, 1.15, 11.9, 1.65, 39, 'FFFFFF', { fontFace: 'Georgia', bold: true });
  text(cover, 'Portfolio review', .72, 2.83, 11.7, .43, 20, light);
  cover.addShape(doc.ShapeType.line, {x:.72, y:3.68, w:11.88, h:0, line:{ color:'58718D', width:1 }});
  pack.metrics.forEach(({ value, label }, i) => {
    text(cover, value, .72 + i*3, 4.08, 2.85, .67, 34, 'FFFFFF', { bold: true });
    text(cover, label, .72 + i*3, 4.88, 2.85, .38, 16, light);
  });
  text(cover, pack.coverage, .72, 5.65, 11.88, .8, 15, light);
  text(cover, formatDate(pack.day) + '   /   ' + pack.decisions + ' recorded ' + (pack.decisions === 1 ? 'decision' : 'decisions'), .72, 6.74, 10, .32, 14, '83EFDB');
  cover.addNotes(clean(pack.name));
  let number = 1;
  for (const group of pack.groups) {
    for (let i = 0; i < group.rows.length; i += 4) {
      const slide = doc.addSlide();
      const rows = group.rows.slice(i, i + 4);
      const span = (i + 1) + '–' + (i + rows.length) + ' of ' + group.rows.length;
      text(slide, short(pack.name, 75), .67, .35, 9.9, .3, 13, teal, { bold: true });
      text(slide, span, 10.6, .35, 2.05, .3, 13, muted, { align: 'right' });
      text(slide, group.title, .67, .78, 12, .55, 30, navy, { fontFace: 'Georgia', bold: true });
      text(slide, group.caption, .67, 1.44, 12, .38, 15, muted);
      rows.forEach((row, index) => {
        const y = 2 + index * 1.14;
        slide.addShape(doc.ShapeType.line, { x:.67, y, w:12, h:0, line:{ color:light, width:1 } });
        text(slide, short(row.title, 68), .67, y+.09, 9, .4, 17, ink, {bold:true});
        text(slide, short(row.context, 162), .67, y+.48, 9, .57, 13, muted);
        text(slide, row.value, 9.86, y+.15, 2.8, .74, 17, teal, {bold:true, align:'right'});
      });
      slide.addNotes(clean(rows.map(row => [row.title, row.value, row.context].join('\n')).join('\n\n')));
      text(slide, 'Pippin   /   ' + date + '     ·     Full entries in speaker notes', .67, 6.85, 10.8, .32, 12, muted);
      text(slide, String(++number).padStart(2,'0'), 11.68, 6.85, 1, .32, 13, navy, {align:'right',bold:true});
    }
  }
  const bytes = await doc.write({ outputType: 'arraybuffer', compression: true });
  if (!(bytes instanceof ArrayBuffer)) throw new Error('The presentation could not be written.');
  return bytes;
}
