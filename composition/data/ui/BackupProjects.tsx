import { Plus } from 'lucide-react';
import type { ReplaceAllSnapshotInput } from '@/composition/data/replace-all-snapshot';
import { formatDate } from '@/shared/lib/format-utils';
import { WarningLine } from './replace-all-parts';

type Project = Pick<ReplaceAllSnapshotInput['projects'][number], 'id' | 'name' | 'updatedAt'>;
type Entry = { project: Project; before?: Project };

function ProjectNames({ label, entries }: { label: string; entries: Entry[] }) {
  return (
    <ul aria-label={label} className="mt-1 grid gap-1 text-muted-foreground">
      {entries.map(({ project, before }) => (
        <li key={project.id} className="wrap-anywhere">
          {before && before.name !== project.name && <>{before.name} <span aria-hidden="true">→</span><span className="sr-only"> becomes </span> </>}
          {project.name}
        </li>
      ))}
    </ul>
  );
}

function Changes({ label, entries, added = false }: { label: string; entries: Entry[]; added?: boolean }) {
  if (!entries.length) return null;
  const title = <span className="font-medium">{label} ({entries.length})</span>;
  return (
    <div>
      {added ? <div className="flex items-start gap-2"><Plus className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{title}</div> : <WarningLine>{title}</WarningLine>}
      <ProjectNames label={label} entries={entries} />
    </div>
  );
}

/** Matching by name would hide the loss of a project when another has the same name. */
export function BackupProjects({ current, backup, exportedAt }: { current: readonly Project[]; backup: ReplaceAllSnapshotInput; exportedAt: string }) {
  const here = new Map(current.map((project) => [project.id, project]));
  const added: Entry[] = [];
  const older: Entry[] = [];
  const shared: Entry[] = [];
  for (const project of backup.projects) {
    const before = here.get(project.id);
    if (!before) added.push({ project });
    else if (Date.parse(before.updatedAt) > Date.parse(project.updatedAt)) older.push({ project, before });
    else shared.push({ project, before });
    here.delete(project.id);
  }
  const missing = [...here.values()].map((project) => ({ project }));
  const time = new Date(exportedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const label = older.length ? 'Other projects in both' : 'Projects in both';
  return (
    <div className="flex min-w-0 flex-col gap-3 text-left text-sm">
      <div className="wrap-anywhere">
        <p className="font-medium">{backup.portfolio.name}</p>
        <time dateTime={exportedAt} className="text-muted-foreground">Exported {formatDate(exportedAt)} at {time}</time>
      </div>
      <div role="region" aria-label="Project changes" tabIndex={0} className="flex max-h-[36dvh] flex-col gap-3 overflow-y-auto border-t pt-3">
        <Changes label="Missing from backup" entries={missing} />
        <Changes label="Older in backup" entries={older} />
        <Changes label="New to this portfolio" entries={added} added />
        {shared.length > 0 && (
          <details>
            <summary className="cursor-pointer font-medium">{label} ({shared.length})</summary>
            <ProjectNames label={label} entries={shared} />
          </details>
        )}
      </div>
    </div>
  );
}
