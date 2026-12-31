import { toast } from 'sonner';
import type { PrismProject } from '@/modules/projects/model';
import { exportProjectsToCsv } from '@/modules/projects/model/project-csv';
import { downloadCsv } from '@/shared/lib/download-csv';

export function exportPipeline(projects: PrismProject[], scope: 'all' | 'filtered' | 'selected', problem: string | null) {
  if (problem) {
    toast.error(problem);
    return;
  }
  const suffix = scope === 'all' ? '' : `-${scope}`;
  downloadCsv(`pippin-pipeline${suffix}.csv`, exportProjectsToCsv(projects));
}
