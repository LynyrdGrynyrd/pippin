import table from './launch-odds-table.json';
import described from './launch-odds-words.json';
import type { LaunchOddsTable } from './launch-odds';

/**
 * The table itself, 105 KB (32 KB as sent): index.ts leaves it out, so that it loads with the screen that needs it. The files' shape is
 * checked by launch-odds.test.ts, not here.
 */
export const LAUNCH_ODDS = { ...table, described } as unknown as LaunchOddsTable;
