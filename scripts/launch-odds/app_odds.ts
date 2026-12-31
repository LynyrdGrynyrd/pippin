/**
 * The odds the app itself gives, for test_words.py and test_card.py to hold beside Python's.
 * Reads { table, cases: [{ described?, answers, what }] } from stdin and writes one { launch, survival } per case.
 *
 *     npx tsx scripts/launch-odds/app_odds.ts < cases.json
 */
import { readFileSync } from 'node:fs';
import { launchOdds, type LaunchAnswers, type LaunchOddsTable } from '@/modules/financials/model';

interface Input {
  table: LaunchOddsTable;
  cases: { described?: LaunchOddsTable['described']; answers: LaunchAnswers; what: string }[];
}

const { table, cases } = JSON.parse(readFileSync(0, 'utf8')) as Input;
process.stdout.write(JSON.stringify(cases.map(({ described = table.described, answers, what }) => launchOdds({ ...table, described }, { answers, what }))));
