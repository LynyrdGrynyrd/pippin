// @vitest-environment node
import { eq } from 'drizzle-orm';
import { beforeEach, afterEach, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import type { DiscussionEntry } from '@/modules/projects/model';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { createDrizzleDAL, type ServerDAL } from '../dal-server';
import { encodeRecord } from '../db-codec/codec';
import { projectCodec } from '../db-codec/project';
import { openOlderDatabase, type OlderDatabase } from './older-database';

let older: OlderDatabase;
let dal: ServerDAL;
const director = { id: 'd', name: 'Drew' };
const reviewer = { id: 'e', name: 'Eli' };
const original = makeProject();
const proposal = (): DiscussionEntry => ({
  id: 'request', author: director, gate: 4, after: null, at: new Date().toISOString(),
  action: { kind: 'request', to: reviewer, text: 'Check the sample' },
});
beforeEach(async () => {
  older = await openOlderDatabase('0068_add_projects_gate_discussion');
  await older.insertOlderRow('projects', encodeRecord(projectCodec, original));
  await older.migrateToCurrent();
  await older.db.insert(schema.user).values([director, reviewer].map((person) => ({
    ...person, role: person === director ? 'director' : 'evaluator', email: person.id + '@example.test',
    createdAt: new Date(), updatedAt: new Date(),
  })));
  dal = createDrizzleDAL(older.db);
});
afterEach(() => older.close());

it('migrates the project intact and restricts the append to a current member on the current version', async () => {
  const { id, updatedAt } = original;
  expect(await dal.projects.get(id)).toEqual(original);
  const entry = proposal();
  await expect(dal.projects.discuss(id, entry, updatedAt, reviewer.id)).rejects.toMatchObject({ status: 403 });
  await dal.projects.discuss(id, entry, updatedAt, director.id);
  const stored = await dal.projects.get(id);
  expect(stored).toEqual({ ...original, gateDiscussion: [entry], updatedAt: entry.at });
  const response: DiscussionEntry = {
    ...entry, id: 'approved', author: reviewer, at: new Date(Date.parse(entry.at) + 100).toISOString(),
    action: { kind: 'approve', requestId: entry.id, text: 'Checked' },
  };
  await expect(dal.projects.discuss(id, response, updatedAt, reviewer.id)).rejects.toMatchObject({ status: 409, current: stored });
  await older.db.update(schema.user).set({ role: 'viewer' }).where(eq(schema.user.id, reviewer.id));
  await expect(dal.projects.discuss(id, response, entry.at, reviewer.id)).rejects.toMatchObject({ status: 403 });
  await older.db.update(schema.user).set({ role: 'evaluator' }).where(eq(schema.user.id, reviewer.id));
  await dal.projects.discuss(id, response, entry.at, reviewer.id);
  expect((await dal.projects.get(id))?.gateDiscussion).toEqual([entry, response]);
  const audit = (await older.client.execute("SELECT fields FROM auditEvents WHERE entity = 'projects' AND action = 'update'")).rows;
  expect(audit.map((row) => row['fields'])).toEqual(['gateDiscussion', 'gateDiscussion']);
});

it('refuses rewriting the log through a project edit or CSV batch and archives imported signers', async () => {
  const { id, updatedAt } = original;
  const entry = proposal();
  await dal.projects.discuss(id, entry, updatedAt, director.id);
  await expect(dal.projects.save(id, original, entry.at, { userId: director.id, name: director.name, mayEdit: true })).rejects.toMatchObject({ status: 403 });
  await expect(dal.projects.saveTogether([{ id, base: entry.at, project: original }])).rejects.toMatchObject({ status: 403 });
  const imported = await dal.projects.create({ ...original, id: 'copy', gateDiscussion: [entry] });
  expect(imported.gateDiscussion).toEqual([{ ...entry, imported: true }]);
  expect((await dal.projects.get(id))?.gateDiscussion).toEqual([entry]);
});
