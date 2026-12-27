'use client';

import { useEffect, useState } from 'react';
import { useStore } from '@/composition/store';
import type { ReviewDraft } from '@/modules/gates/model/review-draft';
import { allows } from '@/platform/auth/permissions';
import { Button } from '@/shared/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';

type Person = { id: string; name: string };

/** Only a director can read the roster. In any workspace a name can be entered by hand. */
export function HoldOwner({ hold, onChange }: { hold: ReviewDraft['hold']; onChange: (hold: ReviewDraft['hold']) => void }) {
  const viewer = useStore((state) => state.viewer);
  const director = useStore((state) => allows(state.viewerRole, 'manage:users'));
  const [people, setPeople] = useState<Person[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!viewer || !director) return;
    const controller = new AbortController();
    void fetch('/api/dal/members', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Team unavailable');
        const members = await response.json() as Person[];
        if (!controller.signal.aborted) setPeople(members.map(({ id, name }) => ({ id, name })));
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [director, viewer]);
  if (!viewer) return null;
  const assign = ({ name, id }: Person) => onChange({ ...hold, owner: name, ownerId: id });
  if (!director || !people.length) {
    return (
      <>
        <Button type="button" size="sm" variant="outline" className="self-start" onClick={() => assign(viewer)}>
          {hold.ownerId === viewer.id ? 'Assigned to me' : 'Assign to me'}
        </Button>
        {director && failed && <p role="status" className="text-xs">Team unavailable. Enter a name above.</p>}
      </>
    );
  }
  return (
    <Select value={hold.ownerId ?? ''} onValueChange={(id) => {
      const person = people.find((p) => p.id === id);
      if (person) assign(person);
    }}>
      <SelectTrigger className="w-full" aria-label="Assign to a teammate">
        <SelectValue placeholder="Assign to a teammate" />
      </SelectTrigger>
      <SelectContent>
        {people.map(({ id, name }) => <SelectItem key={id} value={id}>{name}{id === viewer.id && ' (me)'}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
