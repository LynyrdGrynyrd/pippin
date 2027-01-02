'use client';

/**
 * AddAiRaterModal — lets users paste structured AI output as a new PRISM rater.
 *
 * Two tabs:
 *   1. "Paste JSON"   — parse AiScoresJsonSchema, validate 20 sub-factor IDs, keep the AI-PRISM sections
 *   2. "Manual Entry" — 7 accordion sections, ScoreButtonGroup per sub-factor
 *
 * On save: calls addPrismRaterWithScores from prism-evaluation-slice.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, XCircle } from 'lucide-react';
import { useShallow } from 'zustand/shallow';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { Textarea } from '@/shared/ui/textarea';
import { ScoreButtonGroup } from '@/shared/components/ScoreButtonGroup';
import { ScoreAnchors } from '@/shared/components/ScoreAnchors';
import { STATUS_TONE } from '@/shared/components/status-tone';
import { cn } from '@/shared/lib/utils';
import { newId } from '@/shared/lib/new-id';
import { raterResult, toCriterionScores } from '@/modules/prism/model/prism-calculator';
import { CORE_STUDY_MODELS } from '@/modules/prism/model/ai-jury';
import {
  BYOK_PROVIDERS,
  PRISM_PROMPT_VERSION,
  PS_DISCLAIMER,
  PS_PRISM_LABEL,
  formatPs,
  generatePrismPrompt,
  type ByokProviderId,
} from '@/modules/prism/model';
import { useStore } from '@/composition/store';
import { PRISM_CRITERIA } from '@/modules/prism/model/prism-criteria';
import type { CriterionDefinition } from '@/modules/prism/model/prism-criteria';
import { AI_MODEL_NAME_MAX, AI_RUN_PASTE_MAX, AiRunOutputSchema } from '@/modules/projects/model';
import type { AiRunOutput, PrismRater, PrismRaterScores } from '@/modules/projects/model';
import { AI_RUN_OUTPUT_SECTION_LABELS, SUB_FACTOR_IDS, parseAiScoresPaste, type AiScoresPaste } from '@/modules/prism/model/ai-run-output';
import type { PsModelConfig } from '@/modules/prism/model/ps-model';
import { latestPrompt } from '@/modules/prism/model/prompt-records';
import type { PrismPromptRecord } from '@/modules/projects/model';
import { formatDate } from '@/shared/lib/format-utils';
import { useOpenerFocus } from '@/shared/hooks/use-opener-focus';
import * as z from '@/shared/lib/zod';
import { clearSessionByokKeys, readSessionByokKeys, writeSessionByokKey, type ByokKeyMap } from './byok-session';

const ByokSuccessResponseSchema = z.object({
  ok: z.literal(true),
  scores: z.record(z.string(), z.number().min(0).max(10)),
  count: z.number().int().min(1),
  rawOutput: z.string(),
  output: AiRunOutputSchema,
});

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface AddAiRaterModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  evaluationId: string;
}

// ---------------------------------------------------------------------------
// Parse status types
// ---------------------------------------------------------------------------

type ParseStatus = { kind: 'idle' } | { kind: 'parsing' } | AiScoresPaste;

// ---------------------------------------------------------------------------
// Helper: compute live Ps from a flat scores map + psModel
// ---------------------------------------------------------------------------

const PREVIEW_RATER_ID = '__ai-rater-preview__';

function computeLivePs(scores: Record<string, number>, psModel: PsModelConfig): number | null {
  // The run's own Ps, null until 7 of 7: calculateAllPrism reads human raters only, so it gives an
  // AI run no score.
  return raterResult(
    { id: PREVIEW_RATER_ID, name: 'preview', type: 'ai-generated' },
    [{ raterId: PREVIEW_RATER_ID, criterionScores: toCriterionScores(scores) }],
    psModel,
  ).ps;
}

const NO_PROMPT = 'none';

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** "Copied Dec 11, 2026, 10:00 AM · prism-score/6" */
function promptLabel(prompt: PrismPromptRecord): string {
  return `Copied ${formatDate(prompt.copiedAt)}, ${TIME.format(new Date(prompt.copiedAt))} · ${prompt.version}`;
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

/** Mount only while open: closing unmounts it, which resets the draft. */
export function AddAiRaterModal({
  open,
  onOpenChange,
  projectId,
  evaluationId,
}: AddAiRaterModalProps) {
  const { viewer, prismProjects, portfolioSettings, addPrismRaterWithScores, recordPrismPrompt } = useStore(
    useShallow((s) => ({
      viewer: s.viewer,
      prismProjects: s.prismProjects,
      portfolioSettings: s.portfolioSettings,
      addPrismRaterWithScores: s.addPrismRaterWithScores,
      recordPrismPrompt: s.recordPrismPrompt,
    })),
  );
  // Opened from a plain button: Radix would return focus to <body> when it closes.
  const { focusHandlers: openerFocus } = useOpenerFocus();

  const project = useMemo(
    () => prismProjects.find((p) => p.id === projectId),
    [prismProjects, projectId],
  );
  const evaluation = useMemo(
    () => project?.prismEvaluations.find((e) => e.id === evaluationId),
    [project, evaluationId],
  );
  const raters = useMemo(() => evaluation?.raters ?? [], [evaluation]);
  // The prompt this run answers: the newest copy for a paste, none for manual entry,
  // until the user picks one.
  const prompts = (evaluation?.prompts ?? []).toSorted((a, b) => b.copiedAt.localeCompare(a.copiedAt));
  const [promptChoice, setPromptChoice] = useState<string | null>(null);

  // The model is required: the AI jury gives each model one vote.
  const [model, setModel] = useState('');
  const modelName = model.trim();
  const defaultName = modelName
    ? `${modelName} run ${raters.filter((r) => r.model?.toLowerCase() === modelName.toLowerCase()).length + 1}`
    : '';
  const [raterName, setRaterName] = useState('');

  const [activeTab, setActiveTab] = useState<'paste' | 'manual' | 'byok'>('paste');
  const pasteDefault = activeTab === 'paste' && evaluation ? latestPrompt(evaluation)?.id : undefined;
  const promptId = promptChoice ?? pasteDefault ?? NO_PROMPT;

  // --- Tab 1: Paste JSON state ---
  const [jsonText, setJsonText] = useState('');
  const [parseStatus, setParseStatus] = useState<ParseStatus>({ kind: 'idle' });
  const parseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // --- Tab 2: Manual entry state ---
  const [manualScores, setManualScores] = useState<Record<string, number>>({});
  const [openAccordions, setOpenAccordions] = useState<string[]>([PRISM_CRITERIA[0]!.id]);

  // --- Tab 3: BYOK 1-click AI-PRISM state ---
  type ByokRunStatus =
    | { kind: 'running' }
    | {
        kind: 'success';
        scores: Record<string, number>;
        count: number;
        ps: number | null;
        rawOutput: string;
        output: AiRunOutput;
        promptId: string | null;
        promptVersion: string | null;
      }
    | { kind: 'error'; message: string };

  const [selectedProviders, setSelectedProviders] = useState<ReadonlySet<ByokProviderId>>(new Set());
  const [byokKeys, setByokKeys] = useState<ByokKeyMap>(() => readSessionByokKeys());
  const [byokModels, setByokModels] = useState<Record<ByokProviderId, string>>(() =>
    Object.fromEntries(BYOK_PROVIDERS.map((p) => [p.id, p.defaultModel])) as Record<ByokProviderId, string>,
  );
  const [byokResults, setByokResults] = useState<Partial<Record<ByokProviderId, ByokRunStatus>>>({});
  const [byokRunning, setByokRunning] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  useEffect(() => {
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);

  const activeScores: Record<string, number> = useMemo(() => {
    if (activeTab === 'paste' && parseStatus.kind === 'success') {
      return parseStatus.scores;
    }
    if (activeTab === 'manual') {
      return manualScores;
    }
    return {};
  }, [activeTab, parseStatus, manualScores]);

  const livePs = useMemo(
    () => computeLivePs(activeScores, portfolioSettings.psModel),
    [activeScores, portfolioSettings.psModel],
  );

  const selectedReadyProviders = BYOK_PROVIDERS.filter(
    (p) => selectedProviders.has(p.id) && (byokKeys[p.id]?.trim() ?? '').length > 0,
  );
  const succeededByokRuns = BYOK_PROVIDERS.flatMap((p) => {
    const status = byokResults[p.id];
    return status?.kind === 'success' ? [{ provider: p, status }] : [];
  });
  const hasAnyByokPs = succeededByokRuns.some(({ status }) => status.ps !== null);

  // Parse JSON with debounce
  const handleJsonChange = useCallback((value: string) => {
    setJsonText(value);
    if (parseTimerRef.current) clearTimeout(parseTimerRef.current);
    if (!value.trim()) {
      setParseStatus({ kind: 'idle' });
      return;
    }
    setParseStatus({ kind: 'parsing' });
    parseTimerRef.current = setTimeout(() => {
      setParseStatus(parseAiScoresPaste(value));
    }, 300);
  }, []);

  useEffect(() => {
    return () => {
      if (parseTimerRef.current) clearTimeout(parseTimerRef.current);
    };
  }, []);

  const canSave = useMemo(() => {
    if (activeTab === 'byok') return !byokRunning && succeededByokRuns.length > 0;
    if (modelName === '') return false;
    if (activeTab === 'paste') return parseStatus.kind === 'success';
    return Object.keys(manualScores).length > 0;
  }, [activeTab, byokRunning, succeededByokRuns.length, modelName, parseStatus, manualScores]);

  const toggleProvider = useCallback((providerId: ByokProviderId, checked: boolean) => {
    setSelectedProviders((prev) => {
      const next = new Set(prev);
      if (checked) next.add(providerId);
      else next.delete(providerId);
      return next;
    });
  }, []);

  const handleByokKeyChange = useCallback((providerId: ByokProviderId, value: string) => {
    writeSessionByokKey(providerId, value);
    setByokKeys((prev) => {
      const trimmed = value.trim();
      if (!trimmed) {
        const next = { ...prev };
        delete next[providerId];
        return next;
      }
      return { ...prev, [providerId]: trimmed };
    });
  }, []);

  const handleClearByokKeys = useCallback(() => {
    clearSessionByokKeys();
    setByokKeys({});
  }, []);

  const handleRunByok = useCallback(async () => {
    if (!project || !isOnline || selectedReadyProviders.length === 0) return;
    const prompt = generatePrismPrompt(project);
    const pid = newId();
    const recorded = recordPrismPrompt(projectId, evaluationId, prompt, pid);
    const linkedPromptId = recorded ? pid : null;
    const linkedPromptVersion = recorded ? PRISM_PROMPT_VERSION : null;

    setByokRunning(true);
    setByokResults((prev) => {
      const next = { ...prev };
      for (const p of selectedReadyProviders) next[p.id] = { kind: 'running' };
      return next;
    });

    await Promise.allSettled(
      selectedReadyProviders.map(async (provider) => {
        const apiKey = byokKeys[provider.id]?.trim() ?? '';
        const chosenModel = byokModels[provider.id]?.trim() || provider.defaultModel;
        try {
          const response = await fetch('/api/ai/prism-score', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-provider-api-key': apiKey,
            },
            body: JSON.stringify({ provider: provider.id, model: chosenModel, prompt }),
          });
          const data: unknown = await response.json().catch(() => null);
          const parsed = response.ok ? ByokSuccessResponseSchema.safeParse(data) : null;
          if (!response.ok || !parsed?.success) {
            const message =
              typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string'
                ? data.error
                : 'Provider returned an error.';
            setByokResults((prev) => ({ ...prev, [provider.id]: { kind: 'error', message } }));
            return;
          }
          const payload = parsed.data;
          const ps = computeLivePs(payload.scores, portfolioSettings.psModel);
          setByokResults((prev) => ({
            ...prev,
            [provider.id]: {
              kind: 'success',
              scores: payload.scores,
              count: payload.count,
              ps,
              rawOutput: payload.rawOutput,
              output: payload.output,
              promptId: linkedPromptId,
              promptVersion: linkedPromptVersion,
            },
          }));
        } catch {
          setByokResults((prev) => ({
            ...prev,
            [provider.id]: { kind: 'error', message: 'Network request failed.' },
          }));
        }
      }),
    );

    setByokRunning(false);
  }, [
    project,
    isOnline,
    selectedReadyProviders,
    recordPrismPrompt,
    projectId,
    evaluationId,
    byokKeys,
    byokModels,
    portfolioSettings.psModel,
  ]);

  const handleSave = useCallback(() => {
    if (activeTab === 'byok') {
      const now = new Date().toISOString();
      for (const { provider, status } of succeededByokRuns) {
        const raterId = newId();
        const priorCount = raters.filter((r) => r.model?.toLowerCase() === provider.juryModel.toLowerCase()).length;
        const rater: PrismRater = {
          id: raterId,
          name: `${provider.juryModel} run ${priorCount + 1}`,
          type: 'ai-generated',
          ...(viewer && { userId: viewer.id }),
          model: provider.juryModel,
          scoredAt: now,
          aiRun: {
            source: 'byok',
            promptId: status.promptId,
            promptVersion: status.promptVersion,
            pastedAt: now,
            rawOutput: status.rawOutput,
            ...(Object.keys(status.output).length > 0 ? { output: status.output } : {}),
          },
        };
        const raterScores: PrismRaterScores = {
          raterId,
          criterionScores: toCriterionScores(status.scores),
        };
        addPrismRaterWithScores(projectId, evaluationId, rater, raterScores);
      }
      onOpenChange(false);
      return;
    }

    const scoresToSave =
      activeTab === 'paste' && parseStatus.kind === 'success'
        ? parseStatus.scores
        : manualScores;

    const raterId = `ai-rater-${Date.now()}`;
    const now = new Date().toISOString();
    const answered = evaluation?.prompts?.find((p) => p.id === promptId);
    const rater: PrismRater = {
      id: raterId,
      name: raterName.trim() || defaultName,
      type: 'ai-generated',
      ...(viewer && { userId: viewer.id }),
      model: modelName,
      scoredAt: now,
      // The audit record: what this run answered and what it said, read-only once saved.
      aiRun: {
        source: activeTab,
        promptId: answered?.id ?? null,
        promptVersion: answered?.version ?? null,
        pastedAt: now,
        ...(activeTab === 'paste' ? { rawOutput: jsonText } : {}),
        ...(activeTab === 'paste' && parseStatus.kind === 'success' && Object.keys(parseStatus.output).length > 0
          ? { output: parseStatus.output }
          : {}),
      },
    };
    const raterScores: PrismRaterScores = {
      raterId,
      criterionScores: toCriterionScores(scoresToSave),
    };

    addPrismRaterWithScores(projectId, evaluationId, rater, raterScores);
    onOpenChange(false);
  }, [
    activeTab,
    succeededByokRuns,
    raters,
    parseStatus,
    manualScores,
    raterName,
    defaultName,
    modelName,
    evaluation,
    promptId,
    jsonText,
    projectId,
    evaluationId,
    viewer,
    addPrismRaterWithScores,
    onOpenChange,
  ]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex w-full max-w-2xl flex-col gap-0 overflow-hidden p-0"
        {...openerFocus}
      >
        <DialogHeader className="border-b px-6 py-4">
          <div className="flex items-center justify-between gap-4 pr-6">
            <DialogTitle className="text-lg font-semibold">Add AI Rater</DialogTitle>
            {activeTab !== 'byok' && livePs !== null && (
              <Badge
                variant="secondary"
                className="shrink-0 bg-warning/10 text-warning"
              >
                {PS_PRISM_LABEL} {formatPs(livePs)}
              </Badge>
            )}
          </div>
          {activeTab !== 'byok' && livePs !== null && (
            <p className="text-xs italic text-muted-foreground">{PS_DISCLAIMER}</p>
          )}

          {activeTab !== 'byok' && (
            <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
              <Label htmlFor="ai-rater-model" className="text-sm font-medium">
                Model
              </Label>
              <Input
                id="ai-rater-model"
                list="ai-rater-models"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="h-8 text-base md:text-sm"
                maxLength={AI_MODEL_NAME_MAX}
                required
                aria-required="true"
              />
              <datalist id="ai-rater-models">
                {CORE_STUDY_MODELS.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <Label htmlFor="ai-rater-name" className="text-sm font-medium">
                Rater name
              </Label>
              <Input
                id="ai-rater-name"
                value={raterName}
                onChange={(e) => setRaterName(e.target.value)}
                className="h-8 text-base md:text-sm"
                placeholder={defaultName}
              />
              <Label htmlFor="ai-rater-prompt" className="text-sm font-medium">
                Answers prompt
              </Label>
              <Select value={promptId} onValueChange={setPromptChoice}>
                <SelectTrigger id="ai-rater-prompt" className="h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {prompts.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {promptLabel(p)}
                    </SelectItem>
                  ))}
                  <SelectItem value={NO_PROMPT}>No prompt</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as 'paste' | 'manual' | 'byok')}
          >
            <TabsList aria-label="Entry method" className="mb-4 w-full">
              <TabsTrigger value="paste" className="flex-1">
                Paste JSON
              </TabsTrigger>
              <TabsTrigger value="manual" className="flex-1">
                Manual Entry
              </TabsTrigger>
              <TabsTrigger value="byok" className="flex-1">
                Run with API
              </TabsTrigger>
            </TabsList>

            <TabsContent value="paste" className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ai-json-paste">Paste AI JSON response</Label>
                <Textarea
                  id="ai-json-paste"
                  // The stored copy keeps at most AI_RUN_PASTE_MAX characters.
                  maxLength={AI_RUN_PASTE_MAX}
                  value={jsonText}
                  onChange={(e) => handleJsonChange(e.target.value)}
                  placeholder={'{"scores": {"PA1": 8, "PA2": 7, ...}, "reasoning": {...}}'}
                  className="min-h-[160px] font-mono text-base md:text-xs"
                  aria-describedby="ai-json-status"
                />
              </div>

              <ParseStatusDisplay status={parseStatus} />
            </TabsContent>

            <TabsContent value="manual" className="space-y-3">
              {PRISM_CRITERIA.map((criterion) => (
                <ManualCriterionAccordion
                  key={criterion.id}
                  criterion={criterion}
                  scores={manualScores}
                  isOpen={openAccordions.includes(criterion.id)}
                  onToggle={(id) =>
                    setOpenAccordions((prev) =>
                      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                    )
                  }
                  onScoreChange={(sfId, score) =>
                    setManualScores((prev) => ({ ...prev, [sfId]: score }))
                  }
                />
              ))}
            </TabsContent>

            <TabsContent value="byok" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 p-3">
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                  Keys stay in this browser tab only, are never saved to your portfolio or exported, and are sent only to the provider you choose.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleClearByokKeys}
                  disabled={Object.keys(byokKeys).length === 0 || byokRunning}
                >
                  Clear keys
                </Button>
              </div>

              {hasAnyByokPs && (
                <p className="text-xs italic text-muted-foreground">{PS_DISCLAIMER}</p>
              )}

              <div className="flex flex-col gap-2.5">
                {BYOK_PROVIDERS.map((provider) => {
                  const checked = selectedProviders.has(provider.id);
                  const status = byokResults[provider.id];
                  return (
                    <div key={provider.id} className="flex flex-col gap-2.5 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={`byok-provider-${provider.id}`}
                            checked={checked}
                            onCheckedChange={(value) => toggleProvider(provider.id, value === true)}
                            disabled={byokRunning}
                          />
                          <Label htmlFor={`byok-provider-${provider.id}`} className="font-medium">
                            {provider.label}
                          </Label>
                        </div>
                        {status?.kind === 'running' && (
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            Running...
                          </span>
                        )}
                        {status?.kind === 'success' && (
                          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${STATUS_TONE.success.text}`}>
                            <STATUS_TONE.success.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {status.count}/{SUB_FACTOR_IDS.length} scores
                            {status.ps !== null ? ` · ${PS_PRISM_LABEL} ${formatPs(status.ps)}` : ''}
                          </span>
                        )}
                        {status?.kind === 'error' && (
                          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${STATUS_TONE.danger.text}`}>
                            <STATUS_TONE.danger.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {status.message}
                          </span>
                        )}
                      </div>

                      {checked && (
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <div className="flex flex-col gap-1">
                            <Label htmlFor={`byok-key-${provider.id}`} className="text-xs">
                              {provider.juryModel} API key
                            </Label>
                            <Input
                              id={`byok-key-${provider.id}`}
                              type="password"
                              autoComplete="off"
                              spellCheck={false}
                              placeholder={provider.keyHint}
                              value={byokKeys[provider.id] ?? ''}
                              onChange={(e) => handleByokKeyChange(provider.id, e.target.value)}
                              className="h-8 text-base md:text-xs"
                              disabled={byokRunning}
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <Label htmlFor={`byok-model-${provider.id}`} className="text-xs">
                              {provider.juryModel} model ID
                            </Label>
                            <Input
                              id={`byok-model-${provider.id}`}
                              type="text"
                              maxLength={AI_MODEL_NAME_MAX}
                              value={byokModels[provider.id]}
                              onChange={(e) =>
                                setByokModels((prev) => ({ ...prev, [provider.id]: e.target.value }))
                              }
                              className="h-8 text-base md:text-xs"
                              disabled={byokRunning}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  onClick={() => void handleRunByok()}
                  disabled={!isOnline || byokRunning || !project || selectedReadyProviders.length === 0}
                >
                  {byokRunning && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
                  Run AI-PRISM
                </Button>
                {!isOnline && (
                  <p className="text-xs text-muted-foreground">Reconnect to run API scoring.</p>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>

        <DialogFooter className="border-t px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!canSave}>
            {activeTab === 'byok' ? 'Add to AI Jury' : 'Add AI Rater'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// ParseStatusDisplay
// ---------------------------------------------------------------------------

function ParseStatusDisplay({ status }: { status: ParseStatus }) {
  if (status.kind === 'idle') return null;

  if (status.kind === 'parsing') {
    return (
      <div
        id="ai-json-status"
        className="flex items-center gap-2 text-sm text-muted-foreground"
        aria-live="polite"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Parsing...
      </div>
    );
  }

  if (status.kind === 'error') {
    return (
      <div
        id="ai-json-status"
        role="alert"
        aria-live="polite"
        className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
      >
        <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{status.message}</span>
      </div>
    );
  }

  return (
    <div id="ai-json-status" className="space-y-3" aria-live="polite">
      <div className="flex items-center gap-2 text-sm font-medium text-success">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        {status.count}/{SUB_FACTOR_IDS.length} scores parsed
      </div>
      {Object.keys(status.output).length > 0 && (
        <p className="text-sm">
          Also kept: {AiRunOutputSchema.keyof().options.filter((s) => s in status.output).map((s) => AI_RUN_OUTPUT_SECTION_LABELS[s]).join(', ')}
        </p>
      )}
      {status.dropped.length > 0 && (
        <p className="flex items-center gap-2 text-sm">
          <AlertTriangle role="img" aria-label="Warning" className="h-4 w-4 shrink-0 text-warning" />
          Not kept, not in the expected form: {status.dropped.map((s) => AI_RUN_OUTPUT_SECTION_LABELS[s]).join(', ')}
        </p>
      )}
      {status.ignored.length > 0 && (
        <p className="text-sm">Ignored: {status.ignored.join(', ')}</p>
      )}
      <ScorePreviewTable scores={status.scores} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// ScorePreviewTable — compact grid showing parsed scores by criterion
// ---------------------------------------------------------------------------

const SCORE_COLUMNS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function ScorePreviewTable({ scores }: { scores: Record<string, number> }) {
  return (
    <div className="overflow-hidden rounded-md border text-xs">
      <table className="w-full">
        <thead>
          <tr className="border-b bg-muted/50">
            <th className="px-3 py-2 text-left font-semibold">Criterion</th>
            {SCORE_COLUMNS.map((n) => (
              <th key={n} className="w-7 px-1 py-2 text-center font-normal text-muted-foreground">
                {n}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PRISM_CRITERIA.map((criterion) =>
            criterion.subFactors.map((sf, sfIdx) => {
              const val = scores[sf.id];
              return (
                <tr
                  key={sf.id}
                  className={cn(
                    'border-b last:border-b-0',
                    sfIdx === 0 && 'border-t-2 border-t-border/40',
                  )}
                >
                  <td className="px-3 py-1.5 font-medium">
                    <span className="text-muted-foreground">{sf.id}</span>
                    <span className="ml-1 hidden sm:inline">{sf.name}</span>
                  </td>
                  {SCORE_COLUMNS.map((n) => (
                    <td key={n} className="px-1 py-1.5 text-center">
                      {val === n ? (
                        <span
                          aria-label={`Selected score ${n}`}
                          className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-primary px-0.5 text-xs font-bold leading-none text-primary-foreground ring-1 ring-white/40"
                        >
                          {n}
                        </span>
                      ) : (
                        <span aria-hidden className="text-muted-foreground/30">·</span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ManualCriterionAccordion
// ---------------------------------------------------------------------------

interface ManualCriterionAccordionProps {
  criterion: CriterionDefinition;
  scores: Record<string, number>;
  isOpen: boolean;
  onToggle: (id: string) => void;
  onScoreChange: (subFactorId: string, score: number) => void;
}

function ManualCriterionAccordion({
  criterion,
  scores,
  isOpen,
  onToggle,
  onScoreChange,
}: ManualCriterionAccordionProps) {
  const scoredCount = criterion.subFactors.filter((sf) => scores[sf.id] !== undefined).length;

  return (
    <div className="overflow-hidden rounded-lg border border-border/60 shadow-sm">
      <button
        type="button"
        onClick={() => onToggle(criterion.id)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30"
        aria-expanded={isOpen}
      >
        <div>
          <p className="font-semibold">{criterion.name}</p>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            Weight {(criterion.weight * 10).toFixed(0)}%
          </p>
        </div>
        <div className="flex items-center gap-2">
          {scoredCount > 0 && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {scoredCount}/{criterion.subFactors.length}
            </span>
          )}
          <ChevronDown
            className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-180')}
            aria-hidden="true"
          />
        </div>
      </button>

      {isOpen && (
        <div className="space-y-3 border-t px-4 py-3">
          {criterion.subFactors.map((sf) => (
            <div key={sf.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex items-start gap-1.5">
                <p className="text-sm font-medium">{sf.name}</p>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                  {sf.id}
                </span>
              </div>
              <ScoreButtonGroup
                value={scores[sf.id] ?? null}
                onChange={(score) => onScoreChange(sf.id, score)}
                label={`${sf.name} score`}
              />
              <ScoreAnchors low={sf.lowGuidance} high={sf.highGuidance} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
