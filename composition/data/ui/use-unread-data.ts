'use client';

import { useSyncExternalStore } from 'react';
import { STORAGE_KEYS } from '@/platform/storage/client-storage';
import { getStorageFailures, subscribeStorageFailures } from '../dal-client';
import type { SharedData } from '../shared-data';
import { getUnreadRecords, subscribeUnreadRecords } from '../unread-records';

/** A successful load can still omit records, in the browser or on the server. */
export function useUnreadData() {
  const local = useSyncExternalStore(subscribeStorageFailures, getStorageFailures, getStorageFailures);
  const server = useSyncExternalStore(subscribeUnreadRecords, getUnreadRecords, getUnreadRecords);
  return (kind: SharedData) =>
    local.some(({ key }) => key === STORAGE_KEYS[kind]) || server.some((entry) => entry.kind === kind);
}
