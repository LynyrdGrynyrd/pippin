'use client';

import Link from 'next/link';
import { useStore } from '@/composition/store';

/** Only the link depends on the current portfolio. The worked example always uses the original sample. */
export function CaseStudyProjectLink({ projectId }: { projectId: string }) {
  const available = useStore((s) =>
    s.isHydrated && !s.loadFailures.includes('projects') && s.prismProjects.some((project) => project.id === projectId),
  );
  if (!available) return null;
  return (
    <Link href={`/pipeline/${projectId}`} className="font-medium underline underline-offset-4">
      Open the project
    </Link>
  );
}
