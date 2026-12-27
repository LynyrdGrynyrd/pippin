import { useId, useRef, useState, type FormEvent } from 'react';
import { Copy } from 'lucide-react';
import { ScenarioSchema } from '@/modules/scenarios/model/scenario';
import { FieldError, RequiredMark } from '@/shared/components/FieldError';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';

const SUFFIX = ' (copy)';
const NAME_LIMIT = ScenarioSchema.shape.name.maxLength ?? 200;

interface SaveScenarioCopyProps {
  name: string;
  disabled: boolean;
  manual?: boolean;
  onSave: (name: string) => void;
}

export function SaveScenarioCopy({ name, disabled, onSave, manual = false }: SaveScenarioCopyProps) {
  const title = manual ? 'Save a manual copy' : 'Save a copy';
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const saved = useRef(false);
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  // Leave room for the suffix without cutting a surrogate pair in half.
  const base = (name.trim() || 'Untitled Scenario')
    .slice(0, NAME_LIMIT - SUFFIX.length)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trimEnd();

  function changeOpen(next: boolean) {
    if (next) {
      saved.current = false;
      setInvalid(false);
    }
    setOpen(next);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || saved.current) return;
    const copyName = input.current?.value.trim();
    if (!copyName) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    saved.current = true;
    setOpen(false);
    onSave(copyName);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {/* A held Enter must not reopen the dialog when focus returns here. */}
      <DialogTrigger
        asChild
        onKeyDown={(event) => {
          if (event.repeat) event.preventDefault();
        }}
      >
        <Button type="button" size="sm" variant="outline" disabled={disabled}>
          <Copy aria-hidden="true" />
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {manual && <p className="text-sm">Only the selected projects will be copied. The copy has no budget, funding rules or optimizer result. Any saved original stays unchanged.</p>}
        </DialogHeader>
        <form noValidate onSubmit={save} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={id}>Copy name <RequiredMark /></Label>
            <Input
              id={id}
              ref={input}
              required
              defaultValue={base + SUFFIX}
              maxLength={NAME_LIMIT}
              aria-invalid={invalid}
              aria-describedby={invalid ? `${id}-error` : undefined}
              onChange={(event) => {
                if (event.target.value.trim()) setInvalid(false);
              }}
            />
            {invalid && <FieldError id={`${id}-error`}>Enter a name for the copy.</FieldError>}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={disabled}>Save copy</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
