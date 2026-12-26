/** What the low and the high end of a 1-10 score row mean, under the row. */
export function ScoreAnchors({ low, high }: { low: string; high: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-2 text-xs wrap-anywhere text-muted-foreground">
      <span className="flex-1 basis-24">{low}</span>
      <span className="flex-1 basis-24 text-right">{high}</span>
    </div>
  );
}
