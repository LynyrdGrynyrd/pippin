import type { IdeaPromotion } from '@/modules/ideas/model/idea-model';
import { getStageLabel, isProductProject, PrismProjectSchema, PROCESS_VARIANT_LABELS, TRACK_TYPE_LABELS, trackFitsVariant } from '@/modules/projects/model';
import { labelize } from '@/shared/lib/format-utils';
import { Label } from '@/shared/ui/label';
import { Input } from '@/shared/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';

function Choice<T extends string>({ id, label, value, options, describe, onChange }: {
  id: string;
  label: string;
  value: T;
  options: readonly T[];
  describe: (option: T) => string;
  onChange: (option: T) => void;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} disabled={options.length === 1} onValueChange={(next) => {
        // Radix may send an empty value as the track changes its list of processes.
        const allowed = options.find((option) => option === next);
        if (allowed) onChange(allowed);
      }}>
        <SelectTrigger id={id} className="h-auto min-h-11 text-left [&>span]:line-clamp-none [&>span]:wrap-anywhere">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => <SelectItem key={option} value={option}>{describe(option)}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Discovery starts at Gate 1 on every track. */
export function PromotionFields({ value, onChange }: { value: IdeaPromotion; onChange: (next: IdeaPromotion) => void }) {
  const { trackType, processVariant } = value;
  const { trackType: tracks, processVariant: variants, innovationType: types } = PrismProjectSchema.shape;
  return (
    <fieldset className="min-w-0 space-y-2 rounded-lg border p-3">
      <legend className="px-1 text-sm font-semibold">Project handoff</legend>
      <p className="text-xs text-muted-foreground">
        Save Draft keeps these choices. Promote creates a project in {getStageLabel('discovery', processVariant)} with the review notes attached.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="promotion-lead">Project Lead</Label>
          <Input id="promotion-lead" value={value.lead} onChange={(e) => onChange({ ...value, lead: e.target.value })} />
        </div>
        <Choice
          id="promotion-track" label="Track Type" value={trackType} options={tracks.options}
          describe={(track) => TRACK_TYPE_LABELS[track]}
          onChange={(track) => onChange({
            ...value,
            trackType: track,
            processVariant: track === 'ai-adoption' ? 'rapid' : track === 'technology-development' ? 'td' : 'full',
          })}
        />
        <Choice
          id="promotion-process" label="Process Variant" value={processVariant}
          options={variants.options.filter((variant) => trackFitsVariant({ trackType, processVariant: variant }))}
          describe={(variant) => PROCESS_VARIANT_LABELS[variant]}
          onChange={(variant) => onChange({ ...value, processVariant: variant })}
        />
        {isProductProject(value) && (
          <Choice
            id="promotion-innovation" label="Innovation Type" value={value.innovationType} options={types.options}
            describe={(type) => labelize(type)}
            onChange={(innovationType) => onChange({ ...value, innovationType })}
          />
        )}
      </div>
    </fieldset>
  );
}
