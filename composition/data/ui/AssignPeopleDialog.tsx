'use client';

import { useRef, useState } from 'react';
import { produce } from 'immer';
import { useStore } from '@/composition/store';
import { getPreviousDataInfo } from '@/composition/data/previous-data';
import { applyProjectUpdate } from '@/composition/data/ui/ReplaceAllDialog';
import { useOpenerFocus } from '@/shared/hooks/use-opener-focus';
import { NO_VALUE } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import type { PrismProject } from '@/modules/projects/model';
import { editProject } from '@/modules/projects/state';

const FIELDS = { lead: 'Project lead', sponsor: 'Sponsor' };
type Field = keyof typeof FIELDS;

/** Run each edit on a draft of the copy the dialog showed. Only the single, checked batch reaches the store. */
function prepareWrites(projects: PrismProject[], field: Field, name: string) {
  const store = useStore.getState();
  const writes = [];
  for (const before of projects) {
    const draft = produce({ ...store, prismProjects: [before] }, (state) => {
      editProject(state, before.id, (project) => { project[field] = name; });
    });
    const project = draft.prismProjects[0];
    if (!project || project === before) return null;
    writes.push({ id: before.id, base: before.updatedAt, project });
  }
  return writes;
}

export default function AssignPeopleDialog({ projects, close }: {
  projects: PrismProject[];
  close: (saved: boolean) => void;
}) {
  const [field, setField] = useState<Field>('lead');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(true);
  const committed = useRef(false);
  const [previous] = useState(getPreviousDataInfo);
  const { focusHandlers } = useOpenerFocus({ fallbackToHeading: true });
  const name = value.trim();
  const changes = name ? projects.filter((project) => project[field] !== name) : [];
  const count = changes.length;
  const label = FIELDS[field].toLowerCase();
  const update = async () => {
    if (saving || count === 0) return;
    const writes = prepareWrites(changes, field, name);
    if (!writes) return;
    setSaving(true);
    committed.current = await applyProjectUpdate({
      writes,
      source: `the pipeline ${label} update`,
      keepCopy: true,
      done: `${FIELDS[field]} updated for ${count} ${count === 1 ? 'project' : 'projects'}`,
      failed: 'Assignments could not be saved.',
      stale: 'A project changed during review. Check the latest assignments and try again.',
    });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
      <DialogContent
        {...focusHandlers}
        className="sm:max-w-xl"
        onCloseAutoFocus={(event) => {
          // A successful assignment removes the toolbar, so clear() focuses the header checkbox.
          if (committed.current) event.preventDefault();
          else focusHandlers.onCloseAutoFocus(event);
          close(committed.current);
        }}
      >
        <DialogHeader>
          <DialogTitle>Assign people</DialogTitle>
          <DialogDescription>
            {projects.length} {projects.length === 1 ? 'project' : 'projects'} selected. This updates the project records without sending a notification.
          </DialogDescription>
        </DialogHeader>
        <div role="group" aria-label="Assignment" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          {(['lead', 'sponsor'] as const).map((key) => (
            <Button key={key} variant={field === key ? 'default' : 'ghost'} size="sm" aria-pressed={field === key} disabled={saving}
              onClick={() => { if (field !== key) { setField(key); setValue(''); } }}>
              {FIELDS[key]}
            </Button>
          ))}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="assignment-name">New {label}</Label>
          <Input id="assignment-name" value={value} disabled={saving} onChange={(event) => setValue(event.target.value)} />
        </div>
        <div role="region" aria-label="Review assignments" tabIndex={0} className="max-h-[36dvh] overflow-auto rounded-lg border focus-visible:ring-2 focus-visible:ring-ring">
          <table className="w-full table-fixed text-left text-sm wrap-anywhere">
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr><th className="w-2/5 p-2">Project</th><th className="p-2">Current</th><th className="p-2">New</th></tr>
            </thead>
            <tbody>
              {projects.map((project) => (
                <tr key={project.id} className="border-t align-top">
                  <th scope="row" className="p-2 font-medium">{project.name}</th>
                  <td className="p-2 text-muted-foreground">{project[field] || NO_VALUE}</td>
                  <td className="p-2 font-medium">{name === project[field] ? 'Unchanged' : name || NO_VALUE}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {previous && <p className="text-sm text-muted-foreground wrap-anywhere">Saving replaces the previous Undo copy from {previous.replacedBy}.</p>}
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={saving || count === 0} onClick={update}>
            {saving ? 'Saving…' : count ? `Update ${count} ${count === 1 ? 'project' : 'projects'}` : 'Apply changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
