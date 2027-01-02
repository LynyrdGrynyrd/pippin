import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { DEFAULT_PS_MODEL, PS_DISCLAIMER, PS_PRISM_LABEL } from '@/modules/prism/model';
import { PRISM_CRITERIA } from '@/modules/prism/model/prism-criteria';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';

const store = vi.hoisted(() => ({
  prismProjects: [] as unknown[],
  portfolioSettings: { psModel: undefined as unknown },
  addPrismRaterWithScores: vi.fn(),
  recordPrismPrompt: vi.fn((_projectId: string, _evaluationId: string, _text: string, _id?: string) => true),
  viewer: null as { id: string; name: string } | null,
}));
vi.mock('@/composition/store', () => ({
  useStore: (selector: (state: typeof store) => unknown) => selector(store),
}));

import { AddAiRaterModal } from '../AddAiRaterModal';

store.portfolioSettings.psModel = DEFAULT_PS_MODEL;
const subFactorIds = PRISM_CRITERIA.flatMap((c) => c.subFactors.map((sf) => sf.id));

async function paste(scores: Record<string, number>) {
  render(<AddAiRaterModal open onOpenChange={() => {}} projectId="p1" evaluationId="e1" />);
  fireEvent.change(screen.getByRole('textbox', { name: /json/i }), {
    target: { value: JSON.stringify({ scores }) },
  });
  await screen.findByText(`${Object.keys(scores).length}/${subFactorIds.length} scores parsed`);
}

describe('AddAiRaterModal live Ps', () => {
  it('names its tab list', () => {
    render(<AddAiRaterModal open onOpenChange={() => {}} projectId="p1" evaluationId="e1" />);
    expect(screen.getByRole('tablist', { name: 'Entry method' })).toBeInTheDocument();
  });

  it('shows no Ps for a partial run: a missing sub-factor would count as 0', async () => {
    await paste({ [subFactorIds[0]!]: 8 });
    expect(screen.queryByText(/^Ps\b.*%$/)).toBeNull();
  });

  it('shows the PRISM Ps, named and with its disclaimer, once every sub-factor is scored', async () => {
    await paste(Object.fromEntries(subFactorIds.map((id) => [id, 8])));
    expect(screen.getByText(`${PS_PRISM_LABEL} 75%`)).toBeInTheDocument();
    expect(screen.getByText(PS_DISCLAIMER)).toBeInTheDocument();
  });
});

describe('AddAiRaterModal model', () => {
  const full = Object.fromEntries(subFactorIds.map((id) => [id, 7]));

  it('keeps Add AI Rater disabled until the run names its model', async () => {
    await paste(full);
    const add = screen.getByRole('button', { name: 'Add AI Rater' });
    expect(add).toBeDisabled();
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: '   ' } });
    expect(add).toBeDisabled();
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'Claude' } });
    expect(add).toBeEnabled();
  });

  it("saves the model and names the run after it, counting the model's earlier runs", async () => {
    store.prismProjects = [
      {
        id: 'p1',
        prismEvaluations: [
          { id: 'e1', raters: [{ id: 'old', name: 'Claude run 1', type: 'ai-generated', model: 'Claude' }] },
        ],
      },
    ];
    await paste(full);
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'claude' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));
    expect(store.addPrismRaterWithScores).toHaveBeenCalledWith(
      'p1',
      'e1',
      expect.objectContaining({ type: 'ai-generated', model: 'claude', name: 'claude run 2' }),
      expect.anything(),
    );
    store.prismProjects = [];
  });

  it("marks a run as the signed-in member's, who alone may change it", async () => {
    store.viewer = { id: 'eve', name: 'Eve Evaluator' };
    await paste(full);
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'Claude' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));
    expect(store.addPrismRaterWithScores.mock.lastCall?.[2]).toMatchObject({ type: 'ai-generated', userId: 'eve' });
    store.viewer = null;
  });

  it('has no axe violations with the model field', async () => {
    await paste(full);
    expect(await axe(document.body)).toHaveNoViolations();
  });
});

describe('AddAiRaterModal audit trail', () => {
  const full = Object.fromEntries(subFactorIds.map((id) => [id, 7]));
  const prompts = [
    { id: 'p-old', kind: 'prism-score', version: 'prism-score/2', text: 'old prompt', copiedAt: '2026-12-11T09:00:00.000Z' },
    { id: 'p-new', kind: 'prism-score', version: 'prism-score/2', text: 'new prompt', copiedAt: '2026-12-11T10:00:00.000Z' },
  ];
  const withPrompts = (list: unknown[]) => {
    store.prismProjects = [{ id: 'p1', prismEvaluations: [{ id: 'e1', raters: [], prompts: list }] }];
  };
  const savedRater = () => store.addPrismRaterWithScores.mock.lastCall?.[2] as { aiRun?: Record<string, unknown> };

  beforeAll(() => {
    // Radix Select calls these, and jsdom lacks them.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.releasePointerCapture = () => undefined;
    Element.prototype.scrollIntoView = () => undefined;
  });
  afterEach(() => {
    store.prismProjects = [];
    store.addPrismRaterWithScores.mockClear();
  });

  it('answers the newest copied prompt by default, and stores the pasted output with it', async () => {
    withPrompts(prompts);
    await paste(full);
    expect(screen.getByRole('combobox', { name: 'Answers prompt' })).toHaveTextContent(/prism-score\/2/);
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'Claude' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));

    expect(savedRater().aiRun).toMatchObject({
      source: 'paste',
      promptId: 'p-new',
      promptVersion: 'prism-score/2',
      rawOutput: JSON.stringify({ scores: full }),
    });
    expect(typeof savedRater().aiRun?.['pastedAt']).toBe('string');
  });

  it('answers no prompt when none was copied, and keeps no output for manual entry', async () => {
    withPrompts([]);
    render(<AddAiRaterModal open onOpenChange={() => {}} projectId="p1" evaluationId="e1" />);
    expect(screen.getByRole('combobox', { name: 'Answers prompt' })).toHaveTextContent('No prompt');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Manual Entry' }), { button: 0 });
    fireEvent.click(screen.getByRole('tab', { name: 'Manual Entry' }));
    // The first criterion opens with the tab.
    await userEvent.click(screen.getAllByRole('button', { name: 'Score 7 of 10' })[0]!);
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'Gemini' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));

    expect(savedRater().aiRun).toEqual({ source: 'manual', promptId: null, promptVersion: null, pastedAt: expect.any(String) });
  });

  it('answers no prompt by default on Manual Entry, even when one was copied', async () => {
    withPrompts(prompts);
    render(<AddAiRaterModal open onOpenChange={() => {}} projectId="p1" evaluationId="e1" />);
    expect(screen.getByRole('combobox', { name: 'Answers prompt' })).toHaveTextContent(/prism-score\/2/);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Manual Entry' }), { button: 0 });
    fireEvent.click(screen.getByRole('tab', { name: 'Manual Entry' }));
    expect(screen.getByRole('combobox', { name: 'Answers prompt' })).toHaveTextContent('No prompt');
    await userEvent.click(screen.getAllByRole('button', { name: 'Score 7 of 10' })[0]!);
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'Gemini' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));
    expect(savedRater().aiRun).toMatchObject({ source: 'manual', promptId: null });
  });

  it('can answer no prompt even when one was copied', async () => {
    withPrompts(prompts);
    await paste(full);
    await userEvent.click(screen.getByRole('combobox', { name: 'Answers prompt' }));
    await userEvent.click(screen.getByRole('option', { name: 'No prompt' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'Claude' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));
    expect(savedRater().aiRun).toMatchObject({ promptId: null, promptVersion: null });
  });
});

describe('AddAiRaterModal AI-PRISM output', () => {
  const scores = Object.fromEntries(subFactorIds.map((id) => [id, 8]));
  const risk = { risk: 'Scale-up yield', likelihood: 'medium', impact: 'high', mitigation: 'Pilot run first.' };
  const run = {
    scores,
    reasoning: { PA1: 'Clear advantage.' },
    factorSd: { PA: 1.2 },
    totalSd: 6.5,
    bearCase: 'The incumbent matches the price.',
    risks: [risk],
    nextSteps: ['Run the pilot batch'],
  };

  async function pasteRun(value: object) {
    render(<AddAiRaterModal open onOpenChange={() => {}} projectId="p1" evaluationId="e1" />);
    fireEvent.change(screen.getByRole('textbox', { name: /json/i }), { target: { value: JSON.stringify(value) } });
    await screen.findByText(`${subFactorIds.length}/${subFactorIds.length} scores parsed`);
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'Claude' } });
  }
  const savedRun = () => vi.mocked(store.addPrismRaterWithScores).mock.lastCall![2].aiRun;

  it('keeps every section with the run, and says so', async () => {
    store.addPrismRaterWithScores.mockClear();
    await pasteRun(run);
    expect(screen.getByText('Also kept: criterion SDs, total SD, reasoning, bear case, risks, next steps')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));
    expect(savedRun().output).toEqual({
      factorSd: { PA: 1.2 }, totalSd: 6.5, reasoning: { PA1: 'Clear advantage.' },
      bearCase: run.bearCase, risks: [risk], nextSteps: run.nextSteps,
    });
  });

  it('ignores a stated Ps: the Ps shown and saved come from the scores', async () => {
    store.addPrismRaterWithScores.mockClear();
    await pasteRun({ ...run, ps: 99, totalScore: 99 });
    expect(screen.getByText('Ignored: ps, totalScore')).toBeInTheDocument();
    expect(screen.getByText(`${PS_PRISM_LABEL} 75%`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));
    expect(JSON.stringify(savedRun().output)).not.toContain('99');
  });

  it('drops only a bad risks section and names it', async () => {
    store.addPrismRaterWithScores.mockClear();
    await pasteRun({ ...run, risks: [{ ...risk, likelihood: 'certain' }] });
    expect(screen.getByText('Not kept, not in the expected form: risks')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));
    expect(savedRun().output.risks).toBeUndefined();
    expect(savedRun().output.bearCase).toBe(run.bearCase);
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it('saves no output for scores alone', async () => {
    store.addPrismRaterWithScores.mockClear();
    await pasteRun({ scores });
    expect(screen.queryByText(/^Also kept/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add AI Rater' }));
    expect(savedRun()).not.toHaveProperty('output');
  });
});

describe('AddAiRaterModal paste errors', () => {
  function type(value: string) {
    render(<AddAiRaterModal open onOpenChange={() => {}} projectId="p1" evaluationId="e1" />);
    fireEvent.change(screen.getByRole('textbox', { name: /json/i }), { target: { value } });
  }

  it('refuses a paste with no scores, though it has other sections', async () => {
    type(JSON.stringify({ scores: {}, bearCase: 'A bear case.' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No scores: the "scores" object is empty.');
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'Claude' } });
    expect(screen.getByRole('button', { name: 'Add AI Rater' })).toBeDisabled();
  });

  it('says a paste was cut off at the limit, not that the JSON is malformed', async () => {
    type(`{"scores": {"PA1": 8}, "bearCase": "${'x'.repeat(50_000)}`.slice(0, 50_000));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cut off at 50,000 characters: ask the model for a shorter answer.');
  });

  it('says which score is out of range, and how many are missing, in plain words', async () => {
    type(JSON.stringify({ scores: { PA1: 8, PA2: 12 } }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('PA2 (Superior quality or performance vs. competitors): the score must be a number from 0 to 10. 18 of 20 scores are missing.');
    expect(alert).not.toHaveTextContent(/Schema error|Too big|path:/);
  });

  it('asks for a scores object when the paste has none', async () => {
    type(JSON.stringify({ PA1: 8 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Expected a JSON object with a "scores" object of sub-factor scores');
  });
});

describe('AddAiRaterModal BYOK API runner', () => {
  const full = Object.fromEntries(subFactorIds.map((id) => [id, 8]));
  const project = {
    ...makeProject(),
    id: 'p1',
    prismEvaluations: [{ id: 'e1', raters: [], raterScores: [], prompts: [], calculations: { mainScores: {}, totalScore: null, ps: null, scoredCriteria: 0 } }],
  };

  afterEach(() => {
    window.sessionStorage.clear();
    store.prismProjects = [];
    store.addPrismRaterWithScores.mockClear();
    store.recordPrismPrompt.mockClear();
    vi.restoreAllMocks();
  });

  async function openByok() {
    store.prismProjects = [project];
    render(<AddAiRaterModal open onOpenChange={() => {}} projectId="p1" evaluationId="e1" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Run with API' }));
    return user;
  }

  it('runs 2 providers in parallel, handles partial failure, recomputes Ps, links promptId, and clears session keys', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body)) as { provider: string };
      if (parsed.provider === 'anthropic') {
        return new Response(
          JSON.stringify({
            ok: true,
            provider: 'anthropic',
            model: 'claude-sonnet-4-6',
            scores: full,
            count: 20,
            rawOutput: JSON.stringify({ scores: full, ps: 99, recommendation: 'Go' }),
            output: { recommendation: 'Go' },
            dropped: [],
            ignored: ['ps'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ error: 'Provider rejected the API key.' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    });

    const user = await openByok();
    await user.click(screen.getByRole('checkbox', { name: 'Claude (Anthropic)' }));
    await user.click(screen.getByRole('checkbox', { name: 'ChatGPT (OpenAI)' }));
    await user.type(screen.getByLabelText('Claude API key'), 'sk-ant-test');
    await user.type(screen.getByLabelText('ChatGPT API key'), 'sk-openai-bad');

    expect(window.sessionStorage.getItem('pippin-byok-keys-v1')).toContain('sk-ant-test');
    await user.click(screen.getByRole('button', { name: 'Run AI-PRISM' }));

    expect(await screen.findByText(`20/20 scores · ${PS_PRISM_LABEL} 75%`)).toBeInTheDocument();
    expect(screen.getByText('Provider rejected the API key.')).toBeInTheDocument();
    expect(screen.getByText(PS_DISCLAIMER)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.recordPrismPrompt).toHaveBeenCalledTimes(1);
    const recordedPromptId = store.recordPrismPrompt.mock.calls[0]?.[3];
    expect(typeof recordedPromptId).toBe('string');

    expect(await axe(document.body)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Clear keys' }));
    expect(window.sessionStorage.getItem('pippin-byok-keys-v1')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Add to AI Jury' }));
    expect(store.addPrismRaterWithScores).toHaveBeenCalledTimes(1);
    expect(store.addPrismRaterWithScores.mock.lastCall?.[2]).toMatchObject({
      type: 'ai-generated',
      model: 'Claude',
      aiRun: {
        source: 'byok',
        promptId: recordedPromptId,
        promptVersion: 'prism-score/6',
      },
    });
  });

  it('saves multiple succeeded BYOK runs with distinct IDs', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body)) as { provider: string; model: string };
      return new Response(
        JSON.stringify({
          ok: true,
          provider: parsed.provider,
          model: parsed.model,
          scores: full,
          count: 20,
          rawOutput: JSON.stringify({ scores: full }),
          output: {},
          dropped: [],
          ignored: [],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const user = await openByok();
    await user.click(screen.getByRole('checkbox', { name: 'Claude (Anthropic)' }));
    await user.click(screen.getByRole('checkbox', { name: 'Gemini (Google)' }));
    await user.type(screen.getByLabelText('Claude API key'), 'sk-ant-1');
    await user.type(screen.getByLabelText('Gemini API key'), 'AIza-2');
    await user.click(screen.getByRole('button', { name: 'Run AI-PRISM' }));

    expect(await screen.findAllByText(`20/20 scores · ${PS_PRISM_LABEL} 75%`)).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Add to AI Jury' }));

    expect(store.addPrismRaterWithScores).toHaveBeenCalledTimes(2);
    const id1 = (store.addPrismRaterWithScores.mock.calls[0]?.[2] as { id: string }).id;
    const id2 = (store.addPrismRaterWithScores.mock.calls[1]?.[2] as { id: string }).id;
    expect(id1).not.toBe(id2);
  });
});
