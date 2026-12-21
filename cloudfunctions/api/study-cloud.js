const crypto = require('crypto');
const { createService, actions } = require('./study-service');
function createCloudService(db) {
  const wrap = (tx) => ({
    get: async (table, id) => { if (typeof id !== 'string' || !id) return null;
      return (await tx.collection(table).doc(id).get()).data; },
    async list(table, ownerId) {
      const result = [];
      for (let offset = 0; ; offset += 100) {
        const page = await db.collection(table).where({ ownerId }).skip(offset).limit(100).get();
        result.push(...page.data);
        if (page.data.length < 100) return result;
      }
    },
    async put(table, row) { const { _id, ...data } = row; await tx.collection(table).doc(_id).set({ data }); }
  });
  return { ...createService({ id: (owner, key) => crypto.createHash('sha256').update(JSON.stringify([owner, key])).digest('hex'),
    transaction: (operation) => db.runTransaction((tx) => operation(wrap(tx))) }), actions };
}
module.exports = { createCloudService };
