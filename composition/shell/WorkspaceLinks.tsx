'use client';

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Bookmark } from 'lucide-react';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';
import { useStore } from '@/composition/store';
import { Button } from '@/shared/ui/button';

const WorkspaceDialog = lazy(() => import('./WorkspaceDialog'));

export function WorkspaceLinks() {
  const path = usePathname();
  const current = path.startsWith('/pipeline/') ? path.split('/')[2] : null;
  const id = useStore(s => s.isHydrated && current && s.prismProjects.some(p => p.id === current) ? current : null);
  const member = useStore(s => s.viewer?.id);
  const scope = isAuthEnabled() ? member : 'local';
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!id || !scope) return;
    let cancelled = false;
    void import('./workspace').then(({ readLinks, writeLinks, remember }) => {
      if (cancelled) return;
      const links = readLinks(scope);
      writeLinks(scope, { ...links, recent: remember(id, links.recent) });
    });
    return () => { cancelled = true; };
  }, [id, scope]);

  return (
    <>
      <Button ref={trigger} variant="ghost" aria-label="My workspace" title="My workspace" aria-haspopup="dialog"
        aria-expanded={open} className="w-10 gap-2 px-0 @min-[52rem]:w-auto @min-[52rem]:px-3" onClick={() => setOpen(true)}>
        <Bookmark /><span className="hidden @min-[52rem]:inline">My workspace</span>
      </Button>
      {open && <Suspense fallback={<span role="status" className="sr-only">Opening workspace…</span>}>
        <WorkspaceDialog key={scope} scope={scope} current={id} pipeline={path === '/pipeline'}
          close={() => { setOpen(false); trigger.current?.focus(); }} />
      </Suspense>}
    </>
  );
}
