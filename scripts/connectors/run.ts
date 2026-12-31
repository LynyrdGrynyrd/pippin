import { writeFile } from 'node:fs/promises';
import { jiraIdea, purchaseComparison, sapItemUrl, teamsMessage } from '@/composition/connectors/mappings';
import { ProjectAnswerSchema, ProjectsAnswerSchema } from '@/composition/mcp/portfolio-answers';
import { WriteAnswerSchema } from '@/composition/public-api/agent-inputs';

/** Only messages written here may be shown in a job log. */
export class ConnectorError extends Error {}

function required(value: string | undefined, name: string): string {
  if (!value?.trim()) throw new ConnectorError(`Set ${name} for this company.`);
  return value.trim();
}

function destination(value: string | undefined, name: string, webhook = false): string {
  const url = URL.parse(required(value, name));
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new ConnectorError(`Check ${name}. Use HTTPS without a user, password or fragment.`);
  }
  if (webhook) return url.href;
  if (url.pathname !== '/' || url.search) throw new ConnectorError(`Use only the site origin in ${name}.`);
  return url.origin;
}

async function request(service: string, url: string, authorization: string | null, body?: object) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      Accept: 'application/json',
      ...(authorization && { Authorization: authorization }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    ...(body && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30_000),
    redirect: 'error',
  }).catch(() => { throw new ConnectorError(`${service} request failed. Check delivery before retrying.`); });
  if (!response.ok) throw new ConnectorError(`${service} returned HTTP ${response.status}.`);
  return response;
}

async function save(path: string, contents: string | Uint8Array) {
  try {
    await writeFile(path, contents, { flag: 'wx', mode: 0o600 });
  } catch {
    throw new ConnectorError('Could not save the report. Choose an unused path in a writable private folder.');
  }
}

const usage = 'Use preview, or choose a command from docs/connectors.md and end it with --apply.';

export async function runConnector(args: string[], env: Partial<NodeJS.ProcessEnv>): Promise<string> {
  if (args.length === 1 && args[0] === 'preview') {
    const { connectorExamples } = await import('@/composition/connectors/examples');
    const { projects, ...examples } = connectorExamples();
    return JSON.stringify({ excel: `${projects.length} projects`, ...examples }, null, 2);
  }
  if (args.at(-1) !== '--apply') throw new ConnectorError(usage);
  const [command, key, order, item, stage, file] = args.slice(0, -1);
  if (!key) throw new ConnectorError(usage);
  const site = destination(env.PIPPIN_SITE_URL, 'PIPPIN_SITE_URL');
  const auth = `Bearer ${required(env.PIPPIN_API_TOKEN, 'PIPPIN_API_TOKEN')}`;

  if (command === 'jira' && args.length === 3 && /^[A-Z][A-Z0-9_]*-[1-9]\d*$/.test(key)) {
    const jira = destination(env.JIRA_SITE_URL, 'JIRA_SITE_URL');
    const email = required(env.JIRA_ACCOUNT_EMAIL, 'JIRA_ACCOUNT_EMAIL');
    const token = required(env.JIRA_API_TOKEN, 'JIRA_API_TOKEN');
    const basic = Buffer.from(`${email}:${token}`).toString('base64');
    const issue = await request('Jira', `${jira}/rest/api/3/issue/${key}?fields=summary`, `Basic ${basic}`);
    const idea = jiraIdea(jira, key, await issue.json());
    const response = await request('Pippin', `${site}/api/v1/ideas`, auth, idea);
    const saved = WriteAnswerSchema.parse(await response.json());
    if (saved.undoneBy !== null) return 'This import was undone. The idea stays removed.';
    return saved.repeated ? 'Already imported.' : 'Idea submitted.';
  }

  if (command === 'excel' && args.length === 3 && key.endsWith('.xlsx')) {
    const response = await request('Pippin', `${site}/api/v1/projects`, auth);
    const { projects } = ProjectsAnswerSchema.parse(await response.json());
    const { projectWorkbook } = await import('@/composition/connectors/workbook');
    await save(key, projectWorkbook(projects));
    return 'Excel report saved.';
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(key)) throw new ConnectorError(usage);
  const projectSource = `${site}/api/v1/projects/${key}`;
  async function readProject() {
    const response = await request('Pippin', projectSource, auth);
    const { project } = ProjectAnswerSchema.parse(await response.json());
    if (project.id !== key) throw new ConnectorError('Pippin returned a different project id.');
    return project;
  }

  if (command === 'teams' && args.length === 3) {
    const target = destination(env.TEAMS_WORKFLOW_URL, 'TEAMS_WORKFLOW_URL', true);
    const project = await readProject();
    await request('Teams', target, null, teamsMessage(site, project));
    return 'Teams workflow accepted the card.';
  }

  if (command === 'sap' && args.length === 7 && order && item && stage && file?.endsWith('.json')) {
    const sap = destination(env.SAP_SITE_URL, 'SAP_SITE_URL');
    const purchaseSource = sapItemUrl(sap, order, item);
    const sapAuth = `Bearer ${required(env.SAP_ACCESS_TOKEN, 'SAP_ACCESS_TOKEN')}`;
    const project = await readProject();
    const response = await request('SAP', purchaseSource, sapAuth);
    const comparison = purchaseComparison(projectSource, project, stage, purchaseSource, await response.json());
    await save(file, JSON.stringify(comparison, null, 2));
    return 'Purchase comparison saved.';
  }
  throw new ConnectorError(usage);
}
