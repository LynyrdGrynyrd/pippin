import { PROJECT_NAME_MAX } from '@/modules/projects/model';
import type { ProjectFinancials } from '@/modules/financials/model';
import {
  CSV_COLUMNS, csvNameKey, findSeparator, parseAmount, parseCsv, parseProbability, withDecimalPoint,
  type CsvColumn,
} from '../csv-import';
import { decodeImportFile } from '../read-import-file';
import type { GridRow, Page } from './office';

export type Evidence = NonNullable<ProjectFinancials['importEvidence']>[number];
export type Source = Pick<Evidence, 'file' | 'location' | 'label' | 'raw'>;
export type Input = { field: CsvColumn; sources: (Source & { value: string })[] };
export interface GateFiles {
  projects: { name: string; fields: Input[] }[];
  skipped: (Source & { reason: string })[];
}

// Only unambiguous inputs. In particular, a reported Ps, Pt, ECV or score never becomes an input.
const aliases = new Map<string, CsvColumn>([
  ['project', 'name'], ['projectname', 'name'], ['projecttitle', 'name'],
  ['projectlead', 'lead'], ['projectmanager', 'lead'], ['projectsponsor', 'sponsor'],
  ['projectstage', 'stage'], ['gate', 'gate_number'], ['technologyreadinesslevel', 'trl'],
  ['payoff', 'payoff_pv'], ['presentvalue', 'payoff_pv'],
  ['devcost', 'development_cost'], ['developmentestimate', 'development_cost'],
  ['testingcost', 'validation_cost'], ['validationestimate', 'validation_cost'],
  ['launchcost', 'commercialization_cost'], ['commercialisationcost', 'commercialization_cost'],
  ['scopingcost', 'feasibility_cost'], ['feasibilityestimate', 'feasibility_cost'],
  ['pc', 'prob_commercial_success'], ['pd', 'prob_development'], ['pvvalidation', 'prob_validation'],
  ['pf', 'prob_feasibility'], ['commercialsuccessprobability', 'prob_commercial_success'],
  ['probabilityofcommercialsuccess', 'prob_commercial_success'],
  ['developmentprobability', 'prob_development'], ['validationprobability', 'prob_validation'],
  ['feasibilityprobability', 'prob_feasibility'],
]);

function fieldOf(label: string): CsvColumn | undefined {
  if (label === 'Pv') return 'prob_validation';
  if (label === 'PV') return 'payoff_pv';
  const key = label.toLowerCase().replace(/\s*\((?:\$|usd)\)$/, '').replace(/[\s_-]/g, '');
  return CSV_COLUMNS.find((column) => column.replaceAll('_', '') === key) ?? aliases.get(key);
}

function normalized(field: CsvColumn, raw: string, decimalComma: boolean): string | null {
  if (/^=/.test(raw)) return null;
  if (field === 'gate_number' || field === 'trl') return /^\d+$/.test(raw) ? String(Number(raw)) : null;
  const probability = field.startsWith('prob_');
  if (!(probability || field === 'payoff_pv' || field.endsWith('_cost'))) return raw;
  const text = decimalComma ? withDecimalPoint(raw) : raw;
  // An accounting dash is ambiguous in minutes and old gate decks.
  if (!text || !/\d/.test(text)) return null;
  const value = probability ? parseProbability(text) : parseAmount(text);
  if (value === null || value < 0 || value > Number.MAX_SAFE_INTEGER) return null;
  return String(value);
}

function columnName(index: number) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + (n - 1) % 26) + name;
  }
  return name;
}

type RecordSource = (name: string, source: Source) => void;

function readTable(file: string, sheet: string, rows: GridRow[], record: RecordSource) {
  const start = rows.findIndex(({ cells }) => cells.some((label) => fieldOf(label.trim()) === 'name'));
  if (start < 0) throw new Error(`${sheet || 'Table'} needs a Project or Name column.`);
  const headers = rows[start]!.cells.map((label) => label.trim());
  const names = headers.flatMap((label, i) => fieldOf(label) === 'name' ? [i] : []);
  if (names.length !== 1) throw new Error('Keep just one project name column.');
  for (const { index, cells } of rows.slice(start + 1)) {
    const name = cells[names[0]!] ?? '';
    if (cells.length > headers.length && cells.slice(headers.length).some((cell) => cell.trim())) {
      throw new Error(`Row ${index} is wider than its header. Check delimiters and quote any amount with commas.`);
    }
    cells.forEach((cell, i) => {
      if (i === names[0] || !cell.trim()) return;
      const location = `${sheet ? sheet + '!' : ''}${columnName(i)}${index}`;
      record(name, { file, location, label: headers[i] || 'Unlabelled', raw: cell.trim() });
    });
  }
}

function readLines(file: string, lines: string[], unit: string, record: RecordSource, slide?: number) {
  let name = '';
  lines.forEach((line, i) => {
    const location = slide ? `Slide ${slide}` : `${unit} ${i + 1}`;
    for (const term of line.split(';')) {
      const match = /^\s*([^:=\t]+?)\s*[:=\t]\s*(.*?)\s*$/.exec(term);
      const label = match?.[1]?.trim() || 'Unlabelled';
      const raw = match?.[2] ?? term.trim();
      if (fieldOf(label) === 'name') name = raw;
      else if (raw) record(name, { file, location, label, raw });
    }
  });
}

async function pagesOf(file: File, kind: string) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (kind === 'csv' || kind === 'txt' || kind === 'tsv') {
    const decoded = decodeImportFile(bytes, file.name, 'csv');
    if ('error' in decoded) throw new Error(decoded.error);
    if (kind === 'txt') return { pages: [{ lines: decoded.text.split(/\r\n?|\n/) }], decimalComma: false };
    const { separator, body } = findSeparator(decoded.text);
    const offset = body === decoded.text ? 1 : 2;
    const rows = parseCsv(body, separator).map((cells, i) => ({ cells, index: i + offset }));
    return { pages: [{ rows, sheet: '' }], decimalComma: separator === ';' };
  }
  if (!['xlsx', 'pptx', 'docx'].includes(kind)) throw new Error('Choose CSV, TSV, XLSX, PPTX, DOCX or TXT.');
  const { readOffice } = await import('./office');
  return { pages: readOffice(bytes, kind), decimalComma: false };
}

/** Keep all candidates across files until the user has reviewed the differing values. */
export async function readGateFiles(files: File[]): Promise<GateFiles> {
  if (files.length > 20 || files.reduce((size, file) => size + file.size, 0) > 10 * 1024 ** 2) {
    throw new Error('Choose up to 20 files totalling at most 10 MB.');
  }
  if (new Set(files.map((file) => file.name)).size !== files.length) throw new Error('Give each file a distinct name for source links.');
  const projects = new Map<string, GateFiles['projects'][number]>();
  const skipped: GateFiles['skipped'] = [];
  let count = 0;
  for (const file of files) {
    const kind = file.name.split('.').at(-1)!.toLowerCase();
    try {
      const { pages, decimalComma }: { pages: Page[]; decimalComma: boolean } = await pagesOf(file, kind);
      const record: RecordSource = (title, source) => {
        const name = title.trim();
        const { label, raw, location } = source;
        const field = fieldOf(label);
        if (!field && !/\d/.test(raw)) return;
        if (++count > 5000) throw new Error('Split the import into batches of 5,000 inputs or fewer.');
        if (!name || name.length > PROJECT_NAME_MAX || name.startsWith('=')) {
          skipped.push({ ...source, reason: 'Missing or invalid project name' });
          return;
        }
        if (!field || raw.length > 2000 || label.length > 160 || location.length > 160 || file.name.length > 255) {
          skipped.push({ ...source, reason: field ? 'Source too long' : 'Unknown field or calculated result' });
          return;
        }
        const values = field.startsWith('prob_') || field.endsWith('_cost') || field === 'payoff_pv'
          ? raw.split(/\s+(?:or|versus|vs\.?|\/)\s+/i)
          : [raw];
        const readings = values.map((part) => normalized(field, part, decimalComma));
        if (!readings.every((value) => value !== null)) {
          skipped.push({ ...source, reason: 'Check the value or units' });
          return;
        }
        const key = csvNameKey(name);
        const project = projects.get(key) ?? { name, fields: [] as Input[] };
        const input = project.fields.find((entry) => entry.field === field);
        const sources = readings.map((value) => ({ ...source, value }));
        if (input) input.sources.push(...sources);
        else project.fields.push({ field, sources });
        projects.set(key, project);
      };
      for (const page of pages) {
        if ('rows' in page) readTable(file.name, page.sheet, page.rows, record);
        else readLines(file.name, page.lines, kind === 'txt' ? 'Line' : 'Paragraph', record, page.slide);
      }
    } catch (error) {
      throw new Error(`${file.name} — ${error instanceof Error ? error.message : 'Could not read this file.'}`);
    }
  }
  return { projects: [...projects.values()], skipped };
}
