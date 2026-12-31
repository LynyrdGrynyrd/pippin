'use client';
import type { RefObject } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { labelize } from '@/shared/lib/format-utils';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Input } from '@/shared/ui/input';
import type { InnovationType, PrismProjectStatus } from '@/modules/projects/model';
import { filterCounts, type PipelineView } from './pipeline-view';

/** A filter choice: the value filtered on and the name shown, in the order listed. */
export interface FilterOption<T extends string> {
  value: T;
  label: string;
}

export interface PipelineFilterBarProps {
  view: PipelineView;
  onChange: (change: Partial<PipelineView>) => void;
  stages: FilterOption<string>[];
  innovationTypes: FilterOption<InnovationType>[];
  statuses: FilterOption<PrismProjectStatus>[];
  onClearFilters: () => void;
  /** The search field, which takes focus once Clear filters has gone with the filters. */
  searchRef: RefObject<HTMLInputElement | null>;
}

function FilterDropdown<T extends string>({
  label,
  options,
  selected,
  count = selected.length,
  onChange,
}: {
  label: string;
  options: FilterOption<T>[];
  selected: readonly T[];
  /** How many choices narrow the list: the badge on the button. */
  count?: number;
  onChange: (values: T[]) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 grow gap-1 rounded-lg px-2 sm:grow-0 sm:px-3">
          <span>{label}</span>
          {count > 0 ? <Badge variant="secondary">{count}</Badge> : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={selected.includes(option.value)}
            onCheckedChange={() =>
              onChange(selected.includes(option.value) ? selected.filter((v) => v !== option.value) : [...selected, option.value])
            }
            // Stays open, so several values take one opening.
            onSelect={(event) => event.preventDefault()}
          >
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PipelineFilterBar({ view, onChange, stages, innovationTypes, statuses, onClearFilters, searchRef }: PipelineFilterBarProps) {
  const counts = filterCounts(view);
  const chips = <T extends string>(key: 'stages' | 'types' | 'statuses', values: T[], options: FilterOption<T>[]) =>
    Array.from(new Set(values)).map((value) => {
      const label = options.find((option) => option.value === value)?.label ?? labelize(value);
      return (
        <Button
          key={key + value}
          variant="secondary"
          size="sm"
          className="h-auto min-h-8 max-w-full gap-1 whitespace-normal rounded-full px-3 text-xs"
          aria-label={`Remove ${label} filter`}
          onClick={() => {
            searchRef.current?.focus();
            onChange({ [key]: values.filter((item) => item !== value) });
          }}
        >
          {label}
          <X aria-hidden="true" />
        </Button>
      );
    });

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-0 basis-full sm:min-w-60 sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              aria-label="Search projects"
              value={view.search}
              onChange={(e) => onChange({ search: e.target.value })}
              placeholder="Search projects..."
              className="pl-9"
            />
          </div>

          <div className="hidden items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground lg:flex">
            <SlidersHorizontal className="h-4 w-4" />
            <span>Filters</span>
          </div>

          <FilterDropdown label="Stage" options={stages} selected={view.stages} onChange={(values) => onChange({ stages: values })} />
          <FilterDropdown label="Innovation Type" options={innovationTypes} selected={view.types} onChange={(types) => onChange({ types })} />
          <FilterDropdown
            label="Status"
            options={statuses}
            selected={view.statuses}
            count={counts.status}
            onChange={(values) => onChange({ statuses: values })}
          />
        </div>

        {counts.all > 0 && (
          <Button variant="ghost" size="sm" className="self-start xl:self-auto" onClick={onClearFilters}>
            <X className="h-4 w-4" />
            Clear ({counts.all})
          </Button>
        )}
      </div>
      {counts.all > (view.search.trim() ? 1 : 0) && (
        <div role="group" aria-label="Applied filters" className="flex flex-wrap gap-2">
          {chips('stages', view.stages, stages)}
          {chips('types', view.types, innovationTypes)}
          {counts.status > 0 && chips('statuses', view.statuses, statuses)}
        </div>
      )}
    </div>
  );
}
