const { createService, actions } = require('./study-service');
const keys = { students: 'local_students', wrong_questions: 'local_wrong_questions', practice_records: 'local_practice_records',
  generated_questions: 'local_generated_questions' };
let pending = Promise.resolve();
const service = createService({
  id: (owner, key) => `${owner}:${key}`,
  transaction(operation) {
    const run = pending.then(async () => {
      const staged = new Map();
      const extra = wx.getStorageSync('v2_state') || {};
      const rows = (table) => {
        if (!staged.has(table)) staged.set(table, JSON.parse(JSON.stringify(keys[table]
          ? wx.getStorageSync(keys[table]) || [] : extra[table] || [])));
        return staged.get(table);
      };
      const changed = new Set();
      const result = await operation({ get: async (t, id) => rows(t).find((row) => row._id === id),
        list: async (t, owner) => rows(t).filter((row) => row.ownerId === owner),
        put: async (t, row) => { const index = rows(t).findIndex((r) => r._id === row._id);
          if (index < 0) rows(t).push(row); else rows(t)[index] = row; changed.add(t); } });
      // A single envelope keeps paper results and attempt status consistent on local writes.
      for (const t of changed) if (!keys[t]) extra[t] = staged.get(t);
      if ([...changed].some((t) => !keys[t])) wx.setStorageSync('v2_state', extra);
      for (const t of changed) if (keys[t]) wx.setStorageSync(keys[t], staged.get(t));
      return result;
    });
    pending = run.catch(() => {});
    return run;
  }
});
module.exports = { ...service, actions };
