import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { PROJECT_LANES, PROJECT_LANE_LABELS, type PrismProject } from '@/modules/projects/model';
import { FundingRuleSchema, type FundingRule, type OptimizerSettings } from '@/modules/scenarios/model/scenario';
import { isFundable } from '@/modules/scenarios/model/scenario-engine';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { MoneyInput } from '@/shared/components/MoneyInput';
import { FieldError } from '@/shared/components/FieldError';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { dollars, moneyChange } from './scenario-format';

const LABELS: Record<FundingRule['type'], string> = {
  must: 'Must fund', exclude: 'Leave out', requires: 'Depends on', incompatible: 'Cannot fund together',
  cap: 'Spending cap', joint: 'Joint ECV adjustment',
};

export function ruleText(rule: FundingRule, projects: PrismProject[], run?: OptimizerSettings) {
  const name = (id: string) => projects.find((p) => p.id === id)?.name ??
    (run?.inputs?.find((p) => p.id === id)?.name ?? id) + ' (unavailable)';
  switch (rule.type) {
    case 'must': return 'Must fund ' + name(rule.projectId);
    case 'exclude': return 'Leave out ' + name(rule.projectId);
    case 'requires': return name(rule.projectId) + ' depends on ' + name(rule.otherId);
    case 'incompatible': return 'Cannot fund together · ' + name(rule.projectId) + ' and ' + name(rule.otherId);
    case 'cap': return PROJECT_LANE_LABELS[rule.lane] + ' spending cap · ' + dollars(rule.amount);
    case 'joint': return name(rule.projectId) + ' + ' + name(rule.otherId) + ' · ' + moneyChange(rule.amount) + ' joint ECV · ' + rule.reason;
  }
}

interface PickerProps {
  label: string;
  value: string;
  options: { id: string; name: string }[];
  onChange: (id: string) => void;
}

function Picker({ label, value, options, onChange }: PickerProps) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full min-w-0 sm:w-52" aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent className="max-w-[calc(100vw-2rem)]">
        {options.map(({ id, name }) => <SelectItem key={id} value={id} className="wrap-anywhere">{name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

interface RulesProps {
  projects: PrismProject[];
  rules: FundingRule[];
  run: OptimizerSettings | undefined;
  onChange: (rules: FundingRule[]) => void;
}

export function FundingRules({ projects, rules, run, onChange }: RulesProps) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState('must');
  const [projectId, setProjectId] = useState('');
  const [otherId, setOtherId] = useState('');
  const [lane, setLane] = useState('');
  const [amount, setAmount] = useState<number | string>('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const pair = type === 'requires' || type === 'incompatible' || type === 'joint';
  const options = open ? projects.filter(isFundable) : [];

  function add() {
    const rule = FundingRuleSchema.safeParse({ type, projectId, otherId, lane, amount, reason }).data;
    if (!rule) {
      setError('Complete each field. Choose distinct projects and enter any amount in dollars and cents, excluding zero.');
      return;
    }
    if (rules.some((r) => JSON.stringify(r) === JSON.stringify(rule) ||
        (r.type === 'joint' && rule.type === 'joint' && [r.projectId, r.otherId].includes(rule.projectId) &&
         [r.projectId, r.otherId].includes(rule.otherId)))) {
      setError('That rule or joint adjustment already exists. Remove it before replacing it.');
      return;
    }
    onChange([...rules, rule]);
    setOpen(false);
    setError('');
    setAmount('');
    setReason('');
    setProjectId('');
    setOtherId('');
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-2 text-sm">
      {rules.length > 0 && (
        <ul aria-label="Funding rules" className="w-full divide-y">
          {rules.map((rule, index) => {
            const text = ruleText(rule, projects, run);
            return (
              <li key={index} className="flex items-center justify-between gap-2 py-1">
                <span className="wrap-anywhere">{text}</span>
                <Button variant="ghost" size="sm" aria-label={'Remove rule ' + (index + 1)}
                  onClick={() => onChange(rules.filter((_, i) => i !== index))}>
                  <X aria-hidden className="size-4" /> Remove
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Button variant="outline" size="sm" aria-expanded={open} disabled={rules.length >= 50}
        onClick={() => { setOpen(!open); setError(''); }}>
        <Plus aria-hidden className="size-4" />{open ? 'Cancel rule' : 'Add funding rule'}
      </Button>
      {open && (
        <div className="flex w-full flex-col gap-2 rounded-md border p-3">
          <p>Rules use the exact method. Only projects with a positive ECV and a dollar rank can be funded.</p>
          <div className="flex flex-wrap gap-2">
            <Picker label="Rule" value={type} onChange={(key) => { setType(key); setError(''); }}
              options={Object.entries(LABELS).map(([id, name]) => ({ id, name }))} />
            {type === 'cap' ?
              <Picker label="Project lane" value={lane} onChange={setLane}
                options={PROJECT_LANES.map((id) => ({ id, name: PROJECT_LANE_LABELS[id] }))} /> :
              <Picker label="Project" value={projectId} onChange={setProjectId} options={options} />}
            {pair && <Picker label={type === 'requires' ? 'Prerequisite' : 'Other project'} value={otherId}
              onChange={setOtherId} options={options.filter((p) => p.id !== projectId)} />}
          </div>
          {(type === 'cap' || type === 'joint') && (
            <div>
              <Label htmlFor="funding-amount">{type === 'cap' ? 'Spending cap ($)' : 'Joint ECV adjustment ($, positive or negative)'}</Label>
              <MoneyInput id="funding-amount" className="max-w-52" value={amount} onChange={setAmount} />
            </div>
          )}
          {type === 'joint' && (
            <div>
              <Label htmlFor="funding-reason">Why does funding both change their value?</Label>
              <Input id="funding-reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}
          {error && <FieldError>{error}</FieldError>}
          <Button size="sm" className="self-start" onClick={add}>Add rule</Button>
        </div>
      )}
    </div>
  );
}
