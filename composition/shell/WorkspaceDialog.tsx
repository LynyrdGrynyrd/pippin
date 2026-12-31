'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Pin, X } from 'lucide-react';
import { useStore } from '@/composition/store';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { MAX_LINKS, pipelineLink, readLinks, writeLinks, type Links } from './workspace';
import { shortcuts } from './shortcuts';

type Props = { scope: string | undefined; current: string | null; pipeline: boolean; close: () => void };
const linkClass = 'flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring';

export default function WorkspaceDialog({ scope, current, pipeline, close }: Props) {
  const projects = useStore(s => s.prismProjects);
  const available = useStore(s => s.isHydrated && !s.loadFailures.includes('projects'));
  const [links, setLinks] = useState(() => readLinks(scope ?? ''));
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [newTab] = useState(() => !!document.querySelector('[data-editing="true"]'));
  const target = newTab ? { target: '_blank', rel: 'noopener' } : {};
  const query = pipeline ? pipelineLink(window.location.search).slice('/pipeline'.length) : '';
  const project = (id: string) => projects.find(p => id === p.id);
  const pins = links.pins.filter(id => project(id));
  const recent = links.recent.filter(id => !pins.includes(id) && project(id));
  const duplicate = links.views.some(v => v.title.toLowerCase() === title.trim().toLowerCase());

  function update(change: Partial<Links>, success: string) {
    if (!scope) return;
    const next = { ...readLinks(scope), ...change };
    if (!writeLinks(scope, next)) {
      setMessage('Could not save this shortcut. Check browser storage and try again.');
      return;
    }
    setLinks(next);
    setMessage(success);
    setTitle('');
  }

  const remove = (name: string, onClick: () => void) => (
    <Button variant="ghost" size="icon" aria-label={name} title={name} onClick={onClick}><X /></Button>
  );
  function list(ids: string[], pinned: boolean) {
    return ids.map(id => {
      const name = project(id)?.name ?? '';
      return (
        <li key={id} className="flex items-center justify-between gap-1">
          <Link className={linkClass} href={'/pipeline/' + encodeURIComponent(id)} onClick={close} {...target}>{name}</Link>
          {pinned && remove('Unpin ' + name, () => update({ pins: pins.filter(p => p !== id) }, 'Project unpinned.'))}
        </li>
      );
    });
  }

  return (
    <Dialog open onOpenChange={value => { if (!value) close(); }}>
      <DialogContent className="gap-4 wrap-anywhere sm:max-w-lg">
        <DialogTitle>My workspace</DialogTitle>
        <DialogDescription>
          {isAuthEnabled() ? 'Shortcuts stay in this tab until sign-out.' : 'Shortcuts stay in this browser.'}
          {newTab && ' Links open in a new tab to keep your edits here.'}
        </DialogDescription>
        <nav className="grid gap-2 sm:grid-cols-2" aria-label="Workspace shortcuts">
          {shortcuts.map(({ title: name, href, icon: Icon }) => (
            <Link {...target} key={href} className={linkClass + ' border bg-card'} href={href} onClick={close}>
              <Icon className="size-4 shrink-0 text-primary" />{name}<ArrowUpRight className="ml-auto size-4 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </nav>
        {scope && available && (
          <>
            {current && !pins.includes(current) && (
              pins.length < MAX_LINKS ? (
                <Button variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => update({ pins: [current, ...pins] }, 'Project pinned.')}>
                  <Pin />Pin {project(current)?.name}
                </Button>
              ) : <p className="text-sm">Unpin a project to make space.</p>
            )}
            <div>
              <p className="text-sm font-semibold">Pinned projects</p>
              {pins.length ? <ul>{list(pins, true)}</ul> : <p className="mt-1 text-sm text-muted-foreground">Open a project and pin it here.</p>}
            </div>
            {recent.length > 0 && <div><p className="text-sm font-semibold">Recently opened</p><ul>{list(recent, false)}</ul></div>}
            <div className="border-t pt-4">
              <p className="text-sm font-semibold">Saved pipeline views</p>
              {pipeline ? links.views.length === MAX_LINKS || query.length > 2048 ?
                <p className="mt-2 text-sm"> {query.length > 2048 ? 'Shorten your search to save this view.' : 'Remove a view to make space.'}</p> : (
                <form className="mt-2" onSubmit={e => {
                  e.preventDefault();
                  if (!duplicate && title.trim()) update({ views: [{ title: title.trim(), query }, ...links.views] }, 'View saved.');
                }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input className="min-w-28 flex-1" aria-label="View name" placeholder="Name this view" value={title} maxLength={60} onChange={e => setTitle(e.target.value)} />
                    <Button disabled={!title.trim() || duplicate}>Save view</Button>
                  </div>
                  {duplicate && <p role="alert" className="text-sm">Choose a different name.</p>}
                </form>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">Set filters on the <Link {...target} className="underline" href="/pipeline" onClick={close}>pipeline</Link> and save the view here.</p>
              )}
              <ul className="mt-1">
                {links.views.map(view => (
                  <li key={view.title} className="flex items-center justify-between gap-1">
                    <Link {...target} className={linkClass} href={pipelineLink(view.query)} onClick={close}>{view.title}</Link>
                    {remove('Remove ' + view.title, () => update({views: links.views.filter(v => v.title !== view.title)}, 'View removed.'))}
                  </li>
                ))}
              </ul>
            </div>
            <p role="status" className="text-sm empty:hidden">{message}</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
