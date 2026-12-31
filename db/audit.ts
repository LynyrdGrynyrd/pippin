import { AsyncLocalStorage } from 'node:async_hooks';
import type { Client, InArgs, InStatement, ResultSet, TransactionMode } from '@libsql/client';

/** Each request receives its own object. Only the authenticated server code supplies an actor. */
export const auditScope = new AsyncLocalStorage<{ actor?: string }>();

const setActor = (actor: string) => ({ sql: 'INSERT INTO auditContext (id, actor) VALUES (1, ?)', args: [actor] });
const clearActor = 'DELETE FROM auditContext WHERE id = 1';

/**
 * SQLite serializes writers across processes. Triggers see the actor only inside that writer's
 * transaction. A rollback removes the context with the events. A stand-alone Drizzle write uses
 * a transactional batch so no other request can run between setting the actor and clearing it.
 */
export function auditedClient(client: Client): Client {
  return {
    async execute(statement: InStatement, args?: InArgs): Promise<ResultSet> {
      const actor = auditScope.getStore()?.actor;
      const query = typeof statement === 'string' ? { sql: statement, args: args ?? [] } : statement;
      if (!actor || /^\s*select\b/i.test(query.sql)) return client.execute(query);
      const results = await client.batch([setActor(actor), query, clearActor], 'write');
      return results[1]!;
    },
    async batch(statements, mode) {
      const actor = auditScope.getStore()?.actor;
      if (!actor || mode === 'read') return client.batch(statements, mode);
      const results = await client.batch([setActor(actor), ...statements, clearActor], mode);
      return results.slice(1, -1);
    },
    async transaction(mode?: TransactionMode) {
      const actor = auditScope.getStore()?.actor;
      const tx = await client.transaction(mode);
      if (!actor || mode === 'read') return tx;
      try {
        await tx.execute(setActor(actor));
      } catch (error) {
        await tx.rollback();
        throw error;
      }
      return {
        execute: (statement) => tx.execute(statement),
        batch: (statements) => tx.batch(statements),
        executeMultiple: (statements) => tx.executeMultiple(statements),
        async commit() {
          await tx.execute(clearActor);
          await tx.commit();
        },
        rollback: () => tx.rollback(),
        close: () => tx.close(),
        get closed() { return tx.closed; },
      };
    },
    migrate: (statements) => client.migrate(statements),
    executeMultiple: (statements) => client.executeMultiple(statements),
    sync: () => client.sync(),
    close: () => client.close(),
    reconnect: () => client.reconnect(),
    get closed() { return client.closed; },
    protocol: client.protocol,
  };
}
