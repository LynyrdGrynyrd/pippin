import table from './launch-odds-table.json';
import type { LaunchOddsTable } from './launch-odds';

/**
 * The table itself, 15 KB: index.ts leaves it out, so that it loads with the screen that needs it. The file's shape is
 * checked by launch-odds.test.ts, not here.
 */
export const LAUNCH_ODDS = table as unknown as LaunchOddsTable;
