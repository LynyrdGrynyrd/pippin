import { NO_VALUE } from '@/shared/lib/format-utils';

export function fieldName(field: string) {
  const title = field.replace(/^prob_/, 'Probability of ').replaceAll('_', ' ').replace('payoff pv', 'Payoff PV');
  return title === 'trl' ? 'TRL' : title.charAt(0).toUpperCase() + title.slice(1);
}

export function shown(field: string, value: string) {
  if (value === '') return NO_VALUE;
  if (field.endsWith('_cost') || field === 'payoff_pv') {
    return Number(value).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 16 });
  }
  if (field.startsWith('prob_')) return Number(value).toLocaleString('en-US', { style: 'percent', maximumFractionDigits: 16 });
  return value;
}
