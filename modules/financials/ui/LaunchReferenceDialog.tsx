'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { useStore } from '@/composition/store';
import { DiscardDraftConfirm } from '@/shared/components/DiscardDraftConfirm';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { LAUNCH_REFERENCE_TEXT, askedQuestions, companyAnswers, knownAnswers, launchOdds, withAnswer, wordsText, type LaunchReference } from '@/modules/financials/model';
import { LAUNCH_ODDS } from '@/modules/financials/model/launch-odds-data';
import { LaunchOdds } from './LaunchOdds';

const { questions, launch, survival, version } = LAUNCH_ODDS;
const YEARS = [...launch.filed, ...survival.filed];
const GROUPS = [
  { about: 'company', legend: 'The company' },
  { about: 'name', legend: 'The product' },
] as const;

/** A new reference starts from what the latest one in the portfolio says of the company; nothing else is answered for anybody. */
function firstAnswers(reference: LaunchReference | undefined) {
  const others = () => useStore.getState().prismProjects.flatMap(({ financials }) => (financials.launchReference ? [financials.launchReference] : []));
  return knownAnswers(LAUNCH_ODDS, reference?.answers ?? companyAnswers(LAUNCH_ODDS, others()));
}

/** The questions behind "Names like this one", with the odds as the answers give them. It closes once they are stored. */
export function LaunchReferenceDialog({ reference, onSave, onClose, returnFocus }: {
  reference: LaunchReference | undefined;
  onSave: (reference: LaunchReference) => Promise<boolean>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const [start] = useState(() => firstAnswers(reference));
  const [answers, setAnswers] = useState(start);
  const [what, setWhat] = useState(reference?.what ?? '');
  const [saving, setSaving] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const content = useRef<HTMLDivElement>(null);

  const described = what.trim();
  const given = { answers, ...(described && { what: described }) };
  const odds = launchOdds(LAUNCH_ODDS, given);
  const words = wordsText(LAUNCH_ODDS, described);
  const dirty = described !== (reference?.what ?? '') || questions.some((question) => answers[question.id] !== start[question.id]);
  const close = () => (dirty ? setConfirmingDiscard(true) : onClose());

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !odds) return;
    setSaving(true);
    const stored = await onSave({ ...given, ...odds, version, at: new Date().toISOString() });
    setSaving(false);
    if (stored) onClose();
  };

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && close()}>
        <DialogContent
          ref={content}
          onInteractOutside={(event) => {
            if (dirty) event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{LAUNCH_REFERENCE_TEXT.title}</DialogTitle>
            <DialogDescription>US trademarks filed before launch, {Math.min(...YEARS)} to {Math.max(...YEARS)}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void save(event)} className="flex min-w-0 flex-col gap-4">
            {GROUPS.map(({ about, legend }) => (
              <fieldset key={about} className="grid min-w-0 gap-3 sm:grid-cols-2">
                <legend className="mb-2 text-sm font-semibold">{legend}</legend>
                {about === 'name' && (
                  <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
                    <Label htmlFor={`${id}-what`}>{LAUNCH_REFERENCE_TEXT.what}</Label>
                    <Input id={`${id}-what`} value={what} maxLength={200} autoComplete="off" onChange={(event) => setWhat(event.target.value)} />
                  </div>
                )}
                {askedQuestions(LAUNCH_ODDS, answers).filter((question) => question.about === about).map((question) => (
                  <div key={question.id} className="flex min-w-0 flex-col justify-end gap-1.5">
                    <Label htmlFor={`${id}-${question.id}`}>{question.label}</Label>
                    <Select value={answers[question.id] ?? ''} onValueChange={(answer) => setAnswers((current) => withAnswer(LAUNCH_ODDS, current, question.id, answer))}>
                      <SelectTrigger id={`${id}-${question.id}`}>
                        <SelectValue placeholder="Choose" />
                      </SelectTrigger>
                      <SelectContent>
                        {question.answers.map((answer) => (
                          <SelectItem key={answer.id} value={answer.id}>{answer.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </fieldset>
            ))}
            <div role="status" className="rounded-lg border bg-muted/50 p-4">
              <LaunchOdds odds={odds} answers={answers} />
              {words && <p className="mt-2 text-sm text-muted-foreground">{words}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>Cancel</Button>
              <Button type="submit" disabled={!odds || saving}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <DiscardDraftConfirm
        open={confirmingDiscard}
        onOpenChange={setConfirmingDiscard}
        title="Discard these answers?"
        onDiscard={onClose}
        returnFocus={() => content.current?.focus()}
      />
    </>
  );
}
