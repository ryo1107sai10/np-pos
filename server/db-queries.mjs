import { requireCondition } from './policy.mjs';

export function prepared(db, sql, ...args) {
  return db.prepare(sql).bind(...args);
}

export async function readRows(db, sql, ...args) {
  return (await prepared(db, sql, ...args).all()).results ?? [];
}

export function resultRow(db, sql, ...args) {
  return prepared(db, sql, ...args).first();
}

export function emailAddress(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  requireCondition(email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    400, 'invalid-email', 'メールアドレスを確認してください。');
  return email;
}

// Coalesce independent reads started in the same turn of a single request.
// All statements still have their own tenant, revision and role predicates.
export function batchSnapshotReads(db) {
  let queue = [];
  async function flush() {
    const reads = queue;
    queue = [];
    try {
      const result = await db.batch(reads.map(read => read.statement));
      for (const [index, read] of reads.entries()) read.resolve(result[index]);
    } catch (error) {
      for (const read of reads) read.reject(error);
    }
  }

  function execute(statement) {
    return new Promise((resolve, reject) => {
      if (!queue.length) queueMicrotask(flush);
      queue.push({ statement, resolve, reject });
    });
  }

  return {
    prepare(sql) {
      return {
        bind(...args) {
          const statement = db.prepare(sql).bind(...args);
          return {
            all: () => execute(statement),
            first: async () => (await execute(statement)).results?.[0] ?? null,
          };
        },
      };
    },
  };
}
