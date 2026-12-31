'use client';

import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@/shared/ui/button';

const QuickFindDialog = lazy(() => import('./QuickFindDialog'));
const subscribeToNothing = () => () => {};

function openSearch() {
  return {
    opener: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    // Keep an in-progress form intact even when it has no navigation guard of its own.
    newTab: document.querySelector('[data-editing="true"]') !== null,
  };
}

export function QuickFind() {
  const [search, setSearch] = useState<ReturnType<typeof openSearch> | null>(null);
  const shortcut = useSyncExternalStore(subscribeToNothing, () => /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K', () => 'Ctrl K');

  useEffect(() => {
    if (search) return;
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k' || event.shiftKey || event.altKey ||
          event.defaultPrevented || event.repeat || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="textbox"]')) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], .driver-popover')) return;
      event.preventDefault();
      setSearch(openSearch());
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [search]);

  return (
    <>
      <Button
        variant="outline"
        aria-label="Search projects and pages"
        aria-keyshortcuts="Control+k Meta+k"
        aria-haspopup="dialog"
        aria-expanded={search !== null}
        onClick={() => setSearch(openSearch())}
        className="gap-2 border-border bg-card px-3 text-muted-foreground @max-[17rem]:w-10 @max-[17rem]:px-0 md:max-lg:w-10 @min-[50rem]:min-w-48"
      >
        <Search />
        <span className="@max-[17rem]:sr-only md:max-lg:sr-only">Search</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 py-0.5 font-sans text-xs @min-[50rem]:inline">{shortcut}</kbd>
      </Button>
      {search && (
        <Suspense fallback={<span role="status" className="sr-only">Opening search…</span>}>
          <QuickFindDialog {...search} onClose={() => setSearch(null)} />
        </Suspense>
      )}
    </>
  );
}
