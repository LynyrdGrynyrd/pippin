'use client';

import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useStore } from '@/composition/store';
import { isActiveProject, type PrismProject } from '@/modules/projects/model';
import { FieldError } from '@/shared/components/FieldError';
import { DiscardDraftConfirm } from '@/shared/components/DiscardDraftConfirm';
import { todayIso } from '@/shared/lib/format-utils';
import { newId } from '@/shared/lib/new-id';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/shared/ui/alert-dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { CapacityPlanSchema, mondayOf, type Assignment, type CapacityPerson, type CapacityPlan } from '@/modules/portfolio/model/capacity';
import type { PortfolioView } from '@/modules/portfolio/model/prism-portfolio';

export type CapacityEdit =
  | { kind: 'person'; record?: CapacityPerson }
  | { kind: 'assignment'; record?: Assignment };

const selectClass = 'h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-base md:text-sm';

function AssignmentFields({ work, people, projects }: {
  work: Assignment | undefined;
  people: CapacityPerson[];
  projects: PrismProject[];
}) {
  const open = projects.filter(isActiveProject);
  return (
    <>
      <div className="grid min-w-0 gap-2">
        <Label htmlFor="person">Person</Label>
        <select id="person" name="personId" required className={selectClass} defaultValue={work?.personId ?? ''}>
          <option value="" disabled>Choose a person</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}{person.role && ' · ' + person.role} · {person.availableHours} h/week
            </option>
          ))}
        </select>
      </div>
      <div className="grid min-w-0 gap-2">
        <Label htmlFor="project">Project</Label>
        <select id="project" name="projectId" className={selectClass} required
          defaultValue={open.find((project) => project.id === work?.projectId)?.id ?? ''}>
          <option value="" disabled>Choose an open project</option>
          {open.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="monday">First Monday</Label>
        <Input id="monday" name="monday" required type="date" min="2000-01-03" max="2099-12-31" step={7}
          defaultValue={work?.monday ?? mondayOf(todayIso())} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="grid gap-2">
          <Label htmlFor="weeks">Weeks</Label>
          <Input id="weeks" name="weeks" required type="number" min={1} max={52} defaultValue={work?.weeks ?? 1} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="hours">Hours per week</Label>
          <Input id="hours" name="hours" required type="number" min={1} max={168} defaultValue={work?.hours} />
        </div>
      </div>
    </>
  );
}

function PersonFields({ person }: { person: CapacityPerson | undefined }) {
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="person-name">Name</Label>
        <Input id="person-name" name="name" maxLength={100} required defaultValue={person?.name} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="person-role">Role</Label>
        <Input id="person-role" name="role" maxLength={100} defaultValue={person?.role} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="available">Available hours per week</Label>
        <Input id="available" name="available" required type="number" min={0} max={168} defaultValue={person?.availableHours} />
      </div>
    </>
  );
}

function replace<T extends { id: string }>(records: T[], next: T): T[] {
  return records.some((record) => record.id === next.id)
    ? records.map((record) => record.id === next.id ? next : record)
    : [...records, next];
}

export default function CapacityEditor({ edit, base, projects, close, trigger }: {
  edit: CapacityEdit;
  base: PortfolioView | null;
  projects: PrismProject[];
  close: () => void;
  trigger: HTMLElement;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [changed, setChanged] = useState(false);
  const [discard, setDiscard] = useState(false);
  const plan = base?.settings.capacityPlan ?? { people: [], assignments: [] };
  const save = useStore((s) => s.saveCapacityPlan);
  const title = edit.record ? 'Edit ' + edit.kind : edit.kind === 'person' ? 'Add person' : 'Assign work';
  const cancel = () => {
    if (busy) return;
    if (changed) setDiscard(true);
    else close();
  };

  async function persist(next: CapacityPlan, message: string) {
    if (busy) return;
    const parsed = CapacityPlanSchema.safeParse(next);
    if (!parsed.success) {
      setError(parsed.error.issues[0]!.message);
      return;
    }
    setBusy(true);
    if (await save(parsed.data, base)) {
      toast.success(message);
      close();
    } else {
      setError('Staffing could not be saved. Check the latest plan before retrying.');
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const id = edit.record?.id ?? newId();
    if (edit.kind === 'person') {
      const person = { id, name: String(data.get('name')), role: String(data.get('role')), availableHours: Number(data.get('available')) };
      void persist({ ...plan, people: replace(plan.people, person) }, 'Person saved');
    } else {
      const work = {
        id, personId: String(data.get('personId')), projectId: String(data.get('projectId')),
        monday: String(data.get('monday')), weeks: Number(data.get('weeks')), hours: Number(data.get('hours')),
      };
      void persist({ ...plan, assignments: replace(plan.assignments, work) }, 'Assignment saved');
    }
  }

  const remove = () => {
    if (edit.kind === 'person') {
      void persist({ ...plan, people: plan.people.filter((p) => p.id !== edit.record?.id) }, 'Person removed');
    } else {
      void persist({ ...plan, assignments: plan.assignments.filter((work) => work.id !== edit.record?.id) }, 'Assignment removed');
    }
  };
  const assigned = edit.kind === 'person' && plan.assignments.some((work) => work.personId === edit.record?.id);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) cancel(); }}>
      <DialogContent aria-describedby={undefined} onCloseAutoFocus={(event) => {
        event.preventDefault();
        trigger.focus();
      }}>
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form onSubmit={submit} onChange={() => { setChanged(true); setError(''); }} className="grid min-w-0 gap-4">
          {edit.kind === 'person'
            ? <PersonFields person={edit.record} />
            : <AssignmentFields work={edit.record} people={plan.people} projects={projects} />}
          {error && <FieldError>{error}</FieldError>}
          <DialogFooter>
            {edit.record && !assigned && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="outline" className="sm:mr-auto" disabled={busy}>Remove</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Remove this {edit.kind}?</AlertDialogTitle>
                    <AlertDialogDescription>This removes the {edit.kind} from the staffing plan.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={remove}>Remove {edit.kind}</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            <Button type="button" variant="outline" onClick={cancel} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>Save {edit.kind}</Button>
          </DialogFooter>
        </form>
        <DiscardDraftConfirm open={discard} onOpenChange={setDiscard} title="Discard staffing changes?" onDiscard={close} />
      </DialogContent>
    </Dialog>
  );
}
