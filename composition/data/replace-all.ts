'use client';

import { useStore } from '@/composition/store';
import { getDAL } from '@/composition/store/dal-provider';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';
import { browserDataChanges, currentData, previousDataReplaced, type BrowserDataOptions, type PreviousData } from './previous-data';
import { ReplaceAllSnapshotSchema, type ReplaceAllSnapshotInput } from './replace-all-snapshot';

export interface ReplaceAllOptions extends BrowserDataOptions {
  /** All shared record versions the user saw when asked to confirm. */
  expectedVersions?: string;
  /** Keeps one copy of what is replaced, under this name, for Undo; without it the older copy goes too. */
  replacedBy?: string;
  /** The team write succeeded but this browser could not change all its own values. */
  onBrowserDataError?: () => void;
}

/**
 * The one way to replace all shared data: Replace All with JSON or CSV, Load Demo, Start Fresh, Clear All
 * and Undo. The snapshot is parsed first, so a bad one changes nothing; then what is stored now is
 * read, so a failed read stops the replace; the DAL then writes it all or nothing (localStorage
 * restores its copies, DB mode runs one transaction). Resolves to whether a copy was kept.
 */
export async function replaceAll(snapshot: ReplaceAllSnapshotInput, options: ReplaceAllOptions = {}): Promise<boolean> {
  const next = ReplaceAllSnapshotSchema.parse(snapshot);
  const database = isAuthEnabled();
  const member = database ? useStore.getState().viewer?.id : undefined;
  let previous: PreviousData | undefined;
  let readAt: string | undefined;
  if (options.replacedBy !== undefined || options.expectedVersions !== undefined) {
    // Before the copy: what a colleague stores from here on may be missing from it, and the server then refuses the replace.
    const team = await getDAL().team?.versions();
    readAt = team && JSON.stringify(team.versions);
    previous = await currentData(options.replacedBy, options.expectedVersions);
  }
  const changes = browserDataChanges(options);
  if (database) {
    await getDAL().replaceAll(next, previous, readAt);
    // A different member now owns this tab. Do not hand them the copy or change their drafts.
    if (useStore.getState().viewer?.id !== member) return false;
  } else await getDAL().replaceAll(next, previous, readAt, changes);
  previousDataReplaced(previous);
  if (database) {
    let failed = false;
    for (const [key, value] of changes) {
      try {
        if (value === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, value);
      } catch {
        failed = true;
      }
    }
    if (failed) options.onBrowserDataError?.();
  }
  return previous !== undefined;
}
