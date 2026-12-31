'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { downloadFile } from '@/shared/lib/download-file';
import { Button } from '@/shared/ui/button';
import type { connectorExamples } from './examples';

export function DownloadWorkbook({ projects }: Pick<ReturnType<typeof connectorExamples>, 'projects'>) {
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const { projectWorkbook } = await import('./workbook');
      const bytes = projectWorkbook(projects);
      const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      downloadFile('specialty-materials.xlsx', new Blob([new Uint8Array(bytes)], { type }));
    } catch {
      toast.error('Could not prepare the workbook. Refresh the page and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" onClick={download} disabled={busy} variant="outline" className="h-auto whitespace-normal">
      <Download aria-hidden="true" /> Download sample workbook
    </Button>
  );
}
