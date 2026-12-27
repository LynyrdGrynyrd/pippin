import Link from 'next/link';
import { useStore } from '@/composition/store';
import { formatDate } from '@/shared/lib/format-utils';
import { ideaCardId } from './PrismIdeaCard';

/** Follow the stored promotion link, so renaming the project leaves its review intact. */
export function IdeaHandoff({ projectId }: { projectId: string }) {
  const idea = useStore((state) => state.prismIdeas.find((entry) => entry.promotedToProjectId === projectId));
  if (!idea) return null;

  return (
    <section aria-label="Idea handoff" className="space-y-1 rounded-lg border p-4 text-sm wrap-anywhere">
      <p>
        From idea{' '}
        <Link className="font-medium underline underline-offset-4" href={`/ideas#${encodeURIComponent(ideaCardId(idea.id))}`}>
          {idea.title}
        </Link>
      </p>
      <p className="text-muted-foreground">
        Submitted by {idea.submittedBy}
        {idea.agent && ` through ${idea.agent}`}
        {idea.reviewedBy && ` · Reviewed by ${idea.reviewedBy}`}
        {idea.reviewedAt && ` · ${formatDate(idea.reviewedAt)}`}
        {idea.score !== undefined && ` · Triage score ${idea.score} of 10`}
      </p>
      {idea.reviewNotes && <p className="whitespace-pre-wrap"><span className="font-medium">Review notes</span> {idea.reviewNotes}</p>}
    </section>
  );
}
