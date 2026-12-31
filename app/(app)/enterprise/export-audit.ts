import { toast } from 'sonner';
import { dataProblem } from '@/composition/data/data-problem';
import type { AuditPage } from '@/db/audit-history';
import { csvRow } from '@/modules/projects/model';
import { downloadCsv } from '@/shared/lib/download-csv';

export function exportAuditPage({ entries }: AuditPage) {
  const problem = dataProblem();
  if (problem) {
    toast.error(problem);
    return;
  }
  const first = entries[0];
  const last = entries.at(-1);
  if (!first || !last) return;
  const rows = [
    csvRow(['Event ID', 'Time (UTC)', 'Actor ID', 'Action', 'Record type', 'Record ID', 'Changed fields']),
    ...entries.map(({ id, at, actor, action, entity, recordId, fields }) =>
      csvRow([id, new Date(at).toISOString(), actor, action, entity, recordId, fields])),
  ];
  downloadCsv(`pippin-audit-page-${first.id}-${last.id}.csv`, rows.join('\r\n'));
}
