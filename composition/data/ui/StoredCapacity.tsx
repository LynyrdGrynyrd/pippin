'use client';

import { CapacityPlanner } from '@/modules/portfolio/ui/CapacityPlanner';
import { dataProblem } from '../data-problem';
import { useUnreadData } from './use-unread-data';

export function StoredCapacity() {
  const unread = useUnreadData();
  if (unread('projects') || unread('portfolio')) {
    return <p role="alert">Staffing is unavailable because some project or portfolio records could not be read.</p>;
  }
  return <CapacityPlanner exportProblem={dataProblem} />;
}
