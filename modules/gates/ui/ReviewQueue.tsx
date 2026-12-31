import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/shared/ui/button';

const SHORT_LIST = 4;

/** Keep the first four in agenda order. A long queue mounts its other rows only on request. */
export function ReviewQueue<T>({ entries, label, noun, children }: {
  entries: readonly T[];
  label: string;
  noun: string;
  children: (entry: T) => ReactNode;
}) {
  const id = useId();
  const [all, setAll] = useState(false);
  const Chevron = all ? ChevronUp : ChevronDown;
  return (
    <>
      <ul id={id} aria-label={label} className="divide-y divide-border">
        {(all ? entries : entries.slice(0, SHORT_LIST)).map(children)}
      </ul>
      {entries.length > SHORT_LIST && (
        <>
          <Button variant="outline" size="sm" className="mt-3 h-auto min-h-9 w-full py-1 whitespace-normal print:hidden"
            aria-expanded={all} aria-controls={id} onClick={() => setAll(!all)}>
            {all ? `Show fewer ${noun}` : `Show all ${entries.length} ${noun}`}
            <Chevron aria-hidden="true" />
          </Button>
          {!all && <p className="hidden print:block">Showing {SHORT_LIST} of {entries.length} {noun}.</p>}
        </>
      )}
    </>
  );
}
