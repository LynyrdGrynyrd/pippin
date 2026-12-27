'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { focusPageHeading } from '@/shared/lib/focus';

export function RouteFocusManager() {
  const pathname = usePathname();
  const prior = useRef(pathname);

  useEffect(() => {
    if (prior.current === pathname) return;
    prior.current = pathname;
    // A fragment or edit link names its own destination. Let it receive focus.
    if (window.location.hash || new URLSearchParams(window.location.search).has('edit')) return;
    focusPageHeading();
  }, [pathname]);

  return null;
}
