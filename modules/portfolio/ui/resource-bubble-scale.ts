import type { PrismProject } from '@/modules/projects/model';

type ResourcePoint = {
  size: number;
  resourcesUnit: PrismProject['financials']['resourcesRemainingUnit'];
};

/** Only plotted projects set the scale. Dollars and person-days have no common denominator. */
export function resourceBubbleScale(points: readonly ResourcePoint[]) {
  const unit = points[0]?.resourcesUnit;
  let largest = 0;
  for (const point of points) {
    if (point.resourcesUnit !== unit) {
      return {
        subtitle: 'Equal bubble sizes because projects use both dollars and person-days',
        fraction: () => 0.5,
      };
    }
    largest = Math.max(largest, point.size);
  }
  return {
    subtitle: 'Bubble area: resources remaining',
    fraction: (size: number) => largest > 0 ? Math.max(0, size) / largest : 0,
  };
}
