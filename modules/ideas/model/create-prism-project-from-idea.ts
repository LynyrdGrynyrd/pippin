import { EVEN_PROBABILITIES, newFinancials, newProject, type PrismProject } from '@/modules/projects/model';
import { initialPromotion, type IdeaPromotion } from './idea-model';

interface CreatePrismProjectFromIdeaOptions {
  projectId: string;
  title: string;
  description: string;
  submittedBy: string;
  promotion?: IdeaPromotion;
  tags: string[];
  portfolioId: string;
  /** The portfolio's default discount rate (0-1). */
  discountRate: number;
  createdAt: string;
  /** The brief's product description; blank leaves the brief empty. */
  canvasDescription: string;
}

/** A promoted idea's project: discovery, Gate 1, led by the submitter unless reassigned. Who sponsors it, and its TRL, nobody has said yet. */
export function createPrismProjectFromIdea({
  projectId,
  title,
  description,
  submittedBy,
  promotion = initialPromotion(submittedBy),
  tags,
  portfolioId,
  discountRate,
  createdAt,
  canvasDescription,
}: CreatePrismProjectFromIdeaOptions): PrismProject {
  return newProject(
    {
      id: projectId,
      portfolioId,
      name: title.trim(),
      description: description.trim(),
      stage: 'discovery',
      gateNumber: 1,
      ...promotion,
      sponsor: '',
      tags,
      financials: newFinancials(discountRate, EVEN_PROBABILITIES),
      ...(canvasDescription ? { canvas: { productDescription: canvasDescription.trim() } } : {}),
    },
    createdAt,
  );
}
