import { unzipSync } from 'fflate/browser';

export interface GridRow {
  index: number;
  cells: string[];
}

export type Page =
  | { sheet: string; rows: GridRow[] }
  | { lines: string[]; slide?: number };

function elements(parent: Document | Element, tag: string) {
  return Array.from(parent.getElementsByTagNameNS('*', tag));
}

function text(node: Element) {
  return elements(node, 't').map((part) => part.textContent).join('');
}

/** A two-cell table row can hold one label and value. Preserve the value paragraph's index. */
function paragraphs(page: Document) {
  const parts = elements(page, 'p');
  const lines = parts.map(text);
  const positions = new Map(parts.map((part, i) => [part, i]));
  for (const row of elements(page, 'tr')) {
    const cells = elements(row, 'tc');
    if (cells.length !== 2) continue;
    const [first, second] = cells.map((cell) => elements(cell, 'p'));
    if (first?.length !== 1 || second?.length !== 1) continue;
    const label = positions.get(first[0]!)!;
    const value = positions.get(second[0]!)!;
    if (lines[label]!.includes(':') || !lines[value]) continue;
    lines[value] = `${lines[label]}: ${lines[value]}`;
    lines[label] = '';
  }
  return lines;
}

/** Keep original row and column coordinates even when Excel omits empty cells. */
function spreadsheet(sheet: Document, strings: string[]): GridRow[] {
  return elements(sheet, 'row').map((row, rowIndex) => {
    const cells: string[] = [];
    let index = Number(row.getAttribute('r')) || rowIndex + 1;
    for (const cell of elements(row, 'c')) {
      const address = /^([A-Z]{1,3})(\d+)$/.exec(cell.getAttribute('r') ?? '');
      let column = cells.length;
      if (address) {
        index = Number(address[2]);
        column = Array.from(address[1]!).reduce((n, char) => n * 26 + char.charCodeAt(0) - 64, 0) - 1;
      }
      if (column >= 512) throw new Error('Keep the first 512 columns or fewer.');
      const value = elements(cell, 'v')[0]?.textContent ?? '';
      const formula = elements(cell, 'f')[0];
      const type = cell.getAttribute('t');
      // A cached formula may predate the values in the workbook. Never recalculate or accept it.
      if (formula) cells[column] = `=${formula.textContent}`;
      else if (type === 's') cells[column] = /^\d+$/.test(value) ? strings[Number(value)] ?? '' : '';
      else if (type === 'inlineStr') cells[column] = text(cell);
      else cells[column] = type === 'b' || type === 'e' ? `=${value}` : value;
    }
    return { index, cells };
  });
}

/** Resolve actual worksheet and slide order. Office may keep slide6.xml as the first slide after a reorder. */
export function readOffice(data: Uint8Array, kind: string): Page[] {
  let expanded = 0;
  let entries = 0;
  const parts = unzipSync(data, {
    filter({ name, originalSize, size }) {
      if (++entries > 5000) throw new Error('Too many parts in the Office file.');
      if (!/^(?:word\/document|xl\/(?:workbook|sharedStrings|worksheets\/sheet\d+)|ppt\/(?:presentation|slides\/slide\d+))\.xml$|^(?:ppt\/_rels\/presentation|xl\/_rels\/workbook)\.xml\.rels$/.test(name)) return false;
      expanded += Math.max(size, originalSize);
      if (expanded > 12 * 1024 ** 2) throw new Error('Split the file into smaller documents (12 MB of XML at most).');
      return true;
    },
  });
  function documentAt(path: string): Document {
    const part = parts[path];
    if (!part) throw new Error(`Missing ${path}.`);
    const xml = new TextDecoder('utf-8', { fatal: true }).decode(part);
    if (/<!DOCTYPE/i.test(xml)) throw new Error('Unsupported XML declaration.');
    const parsed = new DOMParser().parseFromString(xml, 'application/xml');
    if (elements(parsed, 'parsererror').length) throw new Error(`Cannot read ${path}.`);
    return parsed;
  }
  if (kind === 'docx') return [{ lines: paragraphs(documentAt('word/document.xml')) }];

  const deck = kind === 'pptx';
  const folder = deck ? 'ppt' : 'xl';
  const manifest = deck ? 'presentation.xml' : 'workbook.xml';
  const contents = documentAt(`${folder}/${manifest}`);
  const relations = documentAt(`${folder}/_rels/${manifest}.rels`);
  const paths = new Map(elements(relations, 'Relationship').map((rel) => [rel.getAttribute('Id'), rel.getAttribute('Target')]));
  const strings = !deck && parts['xl/sharedStrings.xml'] ? elements(documentAt('xl/sharedStrings.xml'), 'si').map(text) : [];
  const pages = elements(contents, deck ? 'sldId' : 'sheet');
  if (pages.length > 250) throw new Error('Split the document into 250 sheets or slides at most.');
  return pages.map((entry, i) => {
    const relation = Array.from(entry.attributes).find((attr) => attr.localName === 'id' && attr.prefix);
    const path = relation && paths.get(relation.value);
    if (!path) throw new Error('The Office file is missing a sheet or slide reference.');
    const page = documentAt(path.startsWith('/') ? path.slice(1) : `${folder}/${path}`);
    if (deck) return { lines: paragraphs(page), slide: i + 1 };
    return { rows: spreadsheet(page, strings), sheet: entry.getAttribute('name') ?? `Sheet ${i + 1}` };
  });
}
