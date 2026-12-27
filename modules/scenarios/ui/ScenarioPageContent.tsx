'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { useStore } from '@/composition/store';
import { allows } from '@/platform/auth/permissions';
import type { OptimizerSettings, Scenario } from '@/modules/scenarios/model/scenario';
import { changedInputs, selectionDiffers } from '@/modules/scenarios/model/funding-analysis';
import { FundingEvidence } from './FundingEvidence';
import { calculateScenarioResult } from '@/modules/scenarios/model/scenario-engine';
import { BudgetOptimizerCard, parseBudget } from './BudgetOptimizerCard';
import { ScenarioDecisions } from './ScenarioDecisions';
import { ScenarioMetrics } from './ScenarioMetrics';
import { ScenarioProjectList } from './ScenarioProjectList';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select';
import { ArrowLeftRight, FileText, Printer, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { isActiveProject } from '@/modules/projects/model';
import { SaveScenarioCopy } from './SaveScenarioCopy';
import { ScenarioComparison, type ComparisonOption } from './ScenarioComparison';

const NEW_NAME = 'My Scenario';

/** A scenario name can repeat. The same number distinguishes the copies in both pickers. */
function namedScenarios(scenarios: Scenario[]) {
  const counts = new Map<string, number>();
  for (const { name } of scenarios) counts.set(name, (counts.get(name) ?? 0) + 1);
  const reserved = new Set(['All open projects', 'New scenario', 'Previous run', 'Current selection']);
  const seen = new Map<string, number>();
  return scenarios.map((scenario) => {
    const { id, name } = scenario;
    let position = seen.get(name) ?? 0;
    let label = name;
    if (reserved.has(name) || counts.get(name) !== 1) {
      // A user may have already called a different scenario "Plan (1)".
      do { label = `${name} (${++position})`; } while (counts.has(label));
    }
    seen.set(name, position);
    return { key: `saved:${id}`, label, scenario };
  });
}

export function ScenarioPageContent() {
  const prismProjects = useStore((s) => s.prismProjects);
  const reviews = useStore((s) => s.gateReviews);
  const reviewsReady = useStore((s) => s.isGateReviewsHydrated);
  const loadGateReviews = useStore((s) => s.loadGateReviews);
  const scenarios = useStore((s) => s.scenarios);
  const isScenariosHydrated = useStore((s) => s.isScenariosHydrated);
  const loadScenarios = useStore((s) => s.loadScenarios);
  const createScenario = useStore((s) => s.createScenario);
  const updateScenario = useStore((s) => s.updateScenario);
  const deleteScenario = useStore((s) => s.deleteScenario);
  // Any role may try a scenario; saving one takes edit:projects, as the API has it.
  const canSave = useStore((s) => allows(s.viewerRole, 'edit:projects'));
  // Set by the confirm button: the delete runs once its dialog has closed.
  const deleting = useRef(false);

  const [scenarioName, setScenarioName] = useState(NEW_NAME);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  // Updates are shown before storage confirms them. Each opened draft owns its versions,
  // so a late reply cannot advance or roll back a different draft.
  const versions = useRef<{ shown: string | null; saved: string | null }>({ shown: null, saved: null });
  // The selection is a draft, a loaded scenario's too: it is stored only on Save or Update.
  const [includedIds, setIncludedIds] = useState<string[]>(() =>
    prismProjects.filter(isActiveProject).map((p) => p.id),
  );
  /** What a new scenario starts with: another list means that someone ticked or unticked a project. */
  const [untouchedIds, setUntouchedIds] = useState(includedIds);
  const [compareWith, setCompareWith] = useState<string | null>(null);
  const [previousRun, setPreviousRun] = useState<ComparisonOption | null>(null);
  const [budget, setBudget] = useState('');
  // Only a successful run changes the settings saved with the selection. The budget being tried can differ.
  const [optimizer, setOptimizer] = useState<OptimizerSettings>();
  const [draft, setDraft] = useState(0);
  const [running, setRunning] = useState(false);
  const [brief, setBrief] = useState(false);
  const [pending, setPending] = useState(false);
  const [legacyOverride, setLegacyOverride] = useState(false);

  useEffect(() => {
    if (!isScenariosHydrated) {
      void loadScenarios();
    }
  }, [isScenariosHydrated, loadScenarios]);

  useEffect(() => {
    if (!reviewsReady && prismProjects.some((p) => p.status === 'on-hold')) void loadGateReviews();
  }, [reviewsReady, loadGateReviews, prismProjects]);

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === activeScenarioId) ?? null,
    [scenarios, activeScenarioId],
  );
  const activeProjects = useMemo(
    () => prismProjects.filter(isActiveProject),
    [prismProjects],
  );

  const manualOverride = legacyOverride || (!!optimizer && selectionDiffers(optimizer, includedIds));
  const stale = useMemo(() => !!optimizer && changedInputs(optimizer, activeProjects).length > 0, [optimizer, activeProjects]);
  // Undo can put the manual draft that preceded a saved constrained run back on screen.
  // Never let that action erase the saved rules, even if no run remains in the draft.
  const prior = activeScenario?.optimizer;
  const lostRules = !optimizer && !!(prior?.excludeOnHold || prior?.rules?.length);
  const blocked = pending || manualOverride || stale || lostRules;
  const currentRun = manualOverride ? undefined : optimizer;

  const saved = useMemo(() => namedScenarios(scenarios), [scenarios]);
  const references = useMemo<ComparisonOption[]>(() => [
    { key: 'all', label: 'All open projects', includedProjectIds: activeProjects.map(({ id }) => id) },
    ...(previousRun ? [previousRun] : []),
    ...saved.map(({ key, label, scenario }) => ({ key, label, includedProjectIds: scenario.includedProjectIds, optimizer: scenario.optimizer })),
  ], [activeProjects, previousRun, saved]);
  const reference = references.find(({ key }) => key === compareWith);
  const baseline = useMemo(() => reference ? calculateScenarioResult(prismProjects, reference.includedProjectIds) : null, [prismProjects, reference]);

  function toggleComparison() {
    const initial = previousRun?.key ?? (activeScenario ? `saved:${activeScenario.id}` : 'all');
    setCompareWith(compareWith === null ? initial : null);
  }

  function select(ids: string[], settings?: OptimizerSettings) {
    // Only changing the selection replaces a run. A failed attempt leaves both sides alone.
    if (currentRun) setPreviousRun({ key: 'previous', label: 'Previous run', includedProjectIds: includedIds, optimizer: currentRun });
    setIncludedIds(ids);
    setOptimizer(settings);
    setLegacyOverride(false);
  }

  function manualSelection(ids: string[]) {
    if (currentRun) setPreviousRun({ key: 'previous', label: 'Previous run', includedProjectIds: includedIds, optimizer: currentRun });
    if (optimizer && !optimizer.inputs) setLegacyOverride(true);
    setIncludedIds(ids);
  }

  function handleToggle(projectId: string) {
    manualSelection(includedIds.includes(projectId) ? includedIds.filter((id) => id !== projectId) : [...includedIds, projectId]);
  }

  function show(scenario?: Scenario) {
    setActiveScenarioId(scenario?.id ?? null);
    versions.current = { shown: scenario?.updatedAt ?? null, saved: scenario?.updatedAt ?? null };
    setScenarioName(scenario?.name ?? NEW_NAME);
    const ids = scenario?.includedProjectIds ?? activeProjects.map((project) => project.id);
    setPreviousRun(null);
    if (compareWith === 'previous') setCompareWith(null);
    setIncludedIds(ids);
    setOptimizer(scenario?.optimizer);
    setLegacyOverride(false);
    setPending(false);
    setUntouchedIds(ids);
    setBudget(scenario?.optimizer ? String(scenario.optimizer.budget) : '');
    // An explicit load, including after a conflict, starts a fresh Undo history.
    setDraft((value) => value + 1);
  }

  async function handleSave(copyName?: string, manual = false) {
    if (running || (blocked && !(copyName && manual))) return;
    const name = copyName ?? (scenarioName.trim() || 'Untitled Scenario');
    // One deleted since it was ticked is no longer listed, and the server refuses its link.
    const existing = new Set(prismProjects.map(({ id }) => id));
    const included = includedIds.filter((id) => existing.has(id));
    const version = versions.current;
    if (!copyName && activeScenario && activeScenario.updatedAt !== version.shown) {
      // Another tab saved it since it was loaded here, and this draft was made from the older copy.
      show(activeScenario);
      toast.error(`Someone else changed “${activeScenario.name}”, so your change was not saved. Their version is shown.`);
    } else if (!copyName && activeScenario) {
      const saving = updateScenario(activeScenario.id, { name, includedProjectIds: included, optimizer });
      const submitted = useStore.getState().scenarios.find((s) => s.id === activeScenario.id)?.updatedAt ?? null;
      version.shown = submitted;
      if (await saving) {
        version.saved = submitted;
        toast.success(`Scenario "${name}" updated.`);
      } else if (version.shown === submitted) {
        // The writer also drops any queued edits after a refusal. Only retry against
        // our last confirmed version, never a colleague's newly loaded one.
        version.shown = version.saved;
      }
    } else {
      const created = createScenario(name, included, (saved) => saved && toast.success(`Scenario "${name}" saved.`), manual ? undefined : optimizer);
      if (manual) {
        show(created);
        return;
      }
      setActiveScenarioId(created.id);
      versions.current = { shown: created.updatedAt, saved: created.updatedAt };
      setScenarioName(created.name);
    }
  }

  /** Deletes the loaded scenario; its selection stays on screen as a new, unsaved one. */
  function handleDeleted() {
    if (!activeScenario) return;
    void deleteScenario(activeScenario.id).then((deleted) => {
      if (deleted) toast.success(`Scenario "${activeScenario.name}" deleted.`);
    });
    setActiveScenarioId(null);
    setScenarioName(NEW_NAME);
    // The Delete button goes with the scenario: focus the name field, which stays.
    document.getElementById('scenario-name')?.focus();
  }

  function handleLoadScenario(key: string) {
    if (key === 'new') show();
    else {
      const item = saved.find((option) => option.key === key);
      if (item) show(item.scenario);
    }
  }

  return (
    <div data-editing={activeScenario !== null || pending || (canSave && (scenarioName !== NEW_NAME || includedIds !== untouchedIds))} className="space-y-4">
      {brief && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button size="sm" variant="outline" onClick={() => setBrief(false)}>Back to scenario</Button>
          <Button size="sm" onClick={() => window.print()}><Printer aria-hidden className="size-4" />Print brief</Button>
        </div>
      )}
      {/* Keep the editor mounted so printing never discards unsaved work or Undo. */}
      <div hidden={brief} className="print:hidden">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          {canSave && (
            <>
              <Label htmlFor="scenario-name" className="sr-only">Scenario name</Label>
              <Input
                id="scenario-name"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                placeholder="Scenario name"
                maxLength={200}
                className="h-9 w-52"
              />
              <Button size="sm" disabled={running || blocked} onClick={() => void handleSave()} className="h-9 gap-1.5">
                <Save className="h-3.5 w-3.5" />
                {activeScenario ? 'Update' : 'Save'}
              </Button>
              {(activeScenario || blocked) && <SaveScenarioCopy name={scenarioName} manual={blocked} disabled={running}
                onSave={(name) => void handleSave(name, blocked)} />}
            </>
          )}
          {scenarios.length > 0 && (
            <Select
              value={activeScenario ? `saved:${activeScenario.id}` : 'new'}
              onValueChange={handleLoadScenario}
            >
              <SelectTrigger className="h-9 w-48 text-sm" aria-label="Load saved scenario">
                <SelectValue placeholder="Load scenario…" />
              </SelectTrigger>
              <SelectContent className="max-w-[calc(100vw-2rem)]">
                <SelectItem value="new">New scenario</SelectItem>
                {saved.map(({ key, label }) => (
                  <SelectItem key={key} value={key} className="wrap-anywhere">
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {canSave && activeScenario && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-1.5">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent
                onCloseAutoFocus={(event) => {
                  if (!deleting.current) return;
                  deleting.current = false;
                  event.preventDefault();
                  handleDeleted();
                }}
              >
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete &ldquo;{activeScenario.name}&rdquo;?</AlertDialogTitle>
                  <AlertDialogDescription>The saved scenario is removed; its projects are not changed.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() => {
                      deleting.current = true;
                    }}
                  >
                    Delete Scenario
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          <Button variant="outline" size="sm" disabled={running} onClick={() => setBrief(true)}>
            <FileText aria-hidden className="size-4" />Funding brief
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={toggleComparison}
            className="h-9 gap-1.5 ml-auto"
            aria-expanded={compareWith !== null}
            aria-controls={compareWith === null ? undefined : 'scenario-comparison'}
          >
            <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
            Compare scenarios
          </Button>
        </div>

        <BudgetOptimizerCard
          key={draft}
          optimizer={optimizer}
          onRunningChange={setRunning}
          onPendingChange={setPending}
          manualOverride={manualOverride}
          projects={activeProjects}
          includedIds={includedIds}
          budget={budget}
          onBudgetChange={setBudget}
          onSelect={select}
        />
      </div>
      {blocked && (
        <p role="alert" className="rounded-md border border-warning/40 p-3 text-sm">
          {manualOverride || lostRules ? 'Manual override. The selection no longer represents the run.' :
            pending ? 'Funding settings changed. The selection still reflects the previous settings.' :
            'The saved run needs review.'}{' '}
          Run again before saving{canSave && ' or save a manual copy without a budget or rules'}.
        </p>
      )}
      <FundingEvidence projects={activeProjects} includedIds={includedIds} name={scenarioName} brief={brief} optimizer={currentRun} />

      {compareWith !== null && (
        <ScenarioComparison
          options={references}
          reference={reference}
          baseline={baseline}
          onChange={setCompareWith}
          projects={activeProjects}
          includedIds={includedIds}
          optimizer={currentRun}
          brief={brief}
        />
      )}

      {/* Two-column layout */}
      <div className={brief ? 'hidden' : 'grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr] print:hidden'}>
        <ScenarioProjectList
          key={draft}
          activeProjects={activeProjects}
          includedIds={includedIds}
          onToggle={handleToggle}
          onSetAll={manualSelection}
        />
        <ScenarioMetrics
          includedProjectIds={includedIds}
          allProjects={prismProjects}
          baseline={baseline}
          budget={parseBudget(budget)}
        />
      </div>

      <ScenarioDecisions projects={activeProjects} includedIds={includedIds} reviews={reviews} brief={brief} />
    </div>
  );
}
