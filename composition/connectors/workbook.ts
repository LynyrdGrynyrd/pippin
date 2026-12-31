import { strToU8, zipSync } from 'fflate';
import type { ProjectSummarySchema } from '@/composition/mcp/portfolio-answers';
import type * as z from '@/shared/lib/zod';

type Project = z.output<typeof ProjectSummarySchema>;
type Value = string | number | null | undefined;

// A single sheet of v1 answers, in API order, with no formulas or references to other workbooks.
const columns: [string, number, (p: Project) => Value][] = [
  ['Project', 45, p => p.name],
  ['Stage', 20, p => p.stage],
  ['Gate number', 15, p => p.gateNumber],
  ['Status', 15, p => p.status],
  ['Innovation type', 19, p => p.innovationType],
  ['Lead', 24, p => p.lead],
  ['Next gate date', 17, p => p.nextGateDate],
  ['ECV (USD)', 18, p => p.ecv],
  ['ECV unavailable', 44, p => p.noEcvReason],
  ['Unconfirmed inputs', 30, p => p.unconfirmedEcvInputs?.join(', ')],
  ['Missing costs', 36, p => p.missingCosts],
  ['Resources remaining', 23, p => p.resourcesRemaining],
  ['Unit', 15, p => p.resourcesRemainingUnit],
  ['PI', 12, p => p.productivityIndex],
  ['Rank', 10, p => p.rank],
  ['Reason unranked', 44, p => p.noRankReason],
  ['PRISM score', 17, p => p.prismScore],
  ['Project ID', 40, p => p.id],
  ['Project version', 29, p => p.version],
];

function cell(value: Value, reference: string): string {
  if (value == null) return '';
  if (typeof value === 'number') return `<c r="${reference}" t="n"><v>${value}</v></c>`;
  // Excel decodes _xHHHH_ in strings. Escape that prefix before escaping the XML itself.
  const text = value.replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_')
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

const spec = 'http://schemas.openxmlformats.org';
const relationships = `${spec}/officeDocument/2006/relationships`;
const sheetType = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

function relationship(type: string, target: string) {
  return strToU8(`<Relationships xmlns="${spec}/package/2006/relationships">
    <Relationship Id="rId1" Type="${relationships}/${type}" Target="${target}"/>
  </Relationships>`);
}

export function projectWorkbook(projects: readonly Project[]) {
  if (projects.length >= 1_048_576) throw new Error('This report exceeds the Excel row limit.');
  const widths = columns.map(([, width], i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('');
  const rows = [undefined, ...projects].map((project, i) => {
    const cells = columns.map(([title, , read], j) =>
      cell(project ? read(project) : title, `${String.fromCharCode(65 + j)}${i + 1}`)).join('');
    return `<row r="${i + 1}">${cells}</row>`;
  });
  const spreadsheet = `${spec}/spreadsheetml/2006/main`;
  return zipSync({
    '[Content_Types].xml': strToU8(`<Types xmlns="${spec}/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${sheetType}.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${sheetType}.worksheet+xml"/>
    </Types>`),
    '_rels/.rels': relationship('officeDocument', 'xl/workbook.xml'),
    'xl/_rels/workbook.xml.rels': relationship('worksheet', 'worksheets/sheet1.xml'),
    'xl/workbook.xml': strToU8(`<workbook xmlns="${spreadsheet}" xmlns:r="${relationships}">
      <sheets><sheet name="Projects" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="${spreadsheet}">
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>${widths}</cols><sheetData>${rows.join('')}</sheetData>
      <autoFilter ref="A1:${String.fromCharCode(64 + columns.length)}${rows.length}"/>
    </worksheet>`),
  });
}
