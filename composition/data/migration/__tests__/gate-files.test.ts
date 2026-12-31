import { strToU8, zipSync } from 'fflate/browser';
import { describe, expect, it } from 'vitest';
import { readGateFiles } from '../gate-files';
import { reviewedRows } from '../review';

function office(name: string, parts: Record<string, string>) {
  const archive = zipSync(Object.fromEntries(Object.entries(parts).map(([part, xml]) => [part, strToU8(xml)])));
  return new File([new Uint8Array(archive)], name);
}

describe('legacy gate files', () => {
  it('links a sparse shared-string workbook and a reordered slide to two competing costs, with no automatic selection', async () => {
    const book = office('Costs.xlsx', {
      'xl/workbook.xml': '<workbook xmlns:r="urn:r"><sheets><sheet name="North" r:id="rId3"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId3" Target="worksheets/sheet2.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>Project</t></si><si><r><t>Sea</t></r><r><t>foam</t></r></si></sst>',
      'xl/worksheets/sheet2.xml': `<worksheet><sheetData>
        <row r="3"><c r="A3" t="s"><v>0</v></c><c r="C3" t="inlineStr"><is><t>Development cost</t></is></c><c r="D3" t="inlineStr"><is><t>ECV</t></is></c></row>
        <row r="7"><c r="A7" t="s"><v>1</v></c><c r="C7"><v>205000</v></c><c r="D7"><f>C7+2</f><v>205002</v></c></row>
      </sheetData></worksheet>`,
    });
    const deck = office('Gate.pptx', {
      'ppt/presentation.xml': '<presentation xmlns:r="urn:r"><sldIdLst><sldId id="9" r:id="id4"/></sldIdLst></presentation>',
      'ppt/_rels/presentation.xml.rels': '<Relationships><Relationship Id="id4" Target="slides/slide6.xml"/></Relationships>',
      'ppt/slides/slide6.xml': '<sld xmlns:a="a"><a:p><a:r><a:t>Project: Seafoam</a:t></a:r></a:p><a:p><a:r><a:t>Development cost: </a:t></a:r><a:r><a:t>$210,000</a:t></a:r></a:p></sld>',
    });
    const batch = await readGateFiles([book, deck]);
    const cost = batch.projects[0]!.fields.find((input) => input.field === 'development_cost')!;
    expect(cost.sources).toMatchObject([{ file: 'Costs.xlsx', location: 'North!C7', value: '205000' }, { file: 'Gate.pptx', location: 'Slide 1', value: '210000' }]);
    expect(reviewedRows(batch, new Map()).conflicts).toBe(1);
    const resolved = reviewedRows(batch, new Map([[cost, '210000']]));
    expect(resolved.csv).toContain('Seafoam');
    expect(resolved.csv).toContain('210000');
    expect(resolved.csv).not.toMatch(/205000|205002/);
    expect(batch.skipped).toMatchObject([{ location: 'North!D7' }]);
  });

  it('finds four known numbers in CSV and Word, rejects unsourced values and never reads Ps as Pc', async () => {
    const csv = new File(['\uFEFFname,stage,PV,Pc,testing cost,Ps\r\n"Ferry, West",development,"$1,200,000",50%,,65%'], 'Projects.csv');
    const minutes = office('Minutes.docx', {
      'word/document.xml': '<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Project: Ferry, West</w:t></w:r></w:p><w:p><w:r><w:t>Launch cost: 0</w:t></w:r></w:p><w:p><w:r><w:t>Pd: 80%</w:t></w:r></w:p></w:body></w:document>',
    });
    const batch = await readGateFiles([csv, minutes]);
    const readings = batch.projects.flatMap(({ fields }) => fields.flatMap((field) => field.sources));
    expect(readings.filter(({ value }) => /\d/.test(value)).map(({ location, value }) => [location, value])).toEqual([
      ['C2', '1200000'], ['D2', '0.5'], ['Paragraph 2', '0'], ['Paragraph 3', '0.8'],
    ]);
    expect(batch.skipped).toMatchObject([{ location: 'F2', raw: '65%' }]);
    expect(batch.projects[0]!.fields.map(({ field }) => field)).not.toContain('validation_cost');
  });

  it('leaves unassigned, unlabelled and ambiguous values out, and treats repeated equal values as corroboration', async () => {
    const notes = new File(['Pc: 20%\nProject: East\nPd: 70%\nPd: 0.7\nForecast: 95%\nFeasibility cost: -\nValidation cost: 3M\nDevelopment cost: $500 or $550'], 'Board.txt');
    const batch = await readGateFiles([notes]);
    const { fields } = batch.projects[0]!;
    const cost = fields.find(({ field }) => field === 'development_cost')!;
    expect(batch.skipped.map(({ location }) => location)).toEqual(['Line 1', 'Line 5', 'Line 6', 'Line 7']);
    expect(reviewedRows(batch, new Map()).conflicts).toBe(1);
    expect(cost.sources.map(({ value }) => value)).toEqual(['500', '550']);
    const skipped = reviewedRows(batch, new Map([[cost, '']]));
    expect(skipped.conflicts).toBe(0);
    expect(skipped.csv).toContain('0.7');
    expect(skipped.csv).not.toMatch(/0\.2|0\.95|500|550|3M/);
  });

  it('rejects unreadable and oversize files before they can turn into empty imports', async () => {
    await expect(readGateFiles([new File(['broken'], 'Damaged.xlsx')])).rejects.toThrow(/Damaged.xlsx/);
    const file = new File(['ignored'], 'Large.csv');
    Object.defineProperty(file, 'size', { value: 20 * 1024 ** 2 });
    await expect(readGateFiles([file])).rejects.toThrow(/MB/);
  });

  it('pairs explicit labels and values across cells in a two-column Word table', async () => {
    const row = (label: string, value: string) => `<w:tr><w:tc><w:p><w:r><w:t>${label}</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>${value}</w:t></w:r></w:p></w:tc></w:tr>`;
    const file = office('Minutes.docx', {
      'word/document.xml': `<w:document xmlns:w="w"><w:tbl>${row('Project', 'Seafoam')}${row('Development cost', '$203,000')}</w:tbl></w:document>`,
    });
    const { projects } = await readGateFiles([file]);
    expect(projects[0]).toMatchObject({ name: 'Seafoam', fields: [{ sources: [{ location: 'Paragraph 4', value: '203000' }] }] });
  });

  it('offers only unambiguous values when the text contains an alternative with unknown units', async () => {
    const notes = new File(['Project: East\nDevelopment cost: 32 or 12M\nPv: 45%\nPV: 35000\npv: 0.25'], 'Board.txt');
    const batch = await readGateFiles([notes]);
    expect(batch.skipped.map(({ location }) => location)).toEqual(['Line 2', 'Line 5']);
    const { csv } = reviewedRows(batch, new Map());
    expect(csv).not.toContain('32');
    expect(csv).toContain('0.45');
    expect(csv).toContain('35000');
  });
});
