const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createBackend } = require('./helpers/api-harness');

function page(name, api) {
  let definition; let sequence = 0; const memory = new Map(); const navigation = [];
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, `../miniprogram/pages/${name}/index.js`), 'utf8'), {
    require(id) {
      if (id.endsWith('/api')) return api;
      if (id.endsWith('/storage')) return { makeId: (prefix) => `${prefix}_request_${++sequence}` };
      if (id.endsWith('/export-client')) return { finish: async (t) => t, open: async () => {} };
      if (id.endsWith('/config/env')) return { cloudEnvId: '' };
      if (id.endsWith('/knowledge-domain')) return require('../miniprogram/services/knowledge-domain');
      if (id.endsWith('/study-domain')) return require('../miniprogram/services/study-domain');
      throw new Error(id);
    },
    Page(value) { definition = value; },
    wx: { getStorageSync: (key) => memory.get(key), setStorageSync: (k, v) => memory.set(k, v), removeStorageSync: (k) => memory.delete(k),
      showModal: ({ success }) => success({ confirm: true }), showToast() {}, navigateTo: ({ url }) => navigation.push(url) }
  });
  return { ...definition, data: structuredClone(definition.data), navigation, setData(patch) { Object.assign(this.data, patch); } };
}
const event = (value, dataset = {}) => ({ detail: { value }, currentTarget: { dataset } });
test('V2 pages: create verified scope, classify, print selection, draft/submit/regrade and re-open paper', async () => {
  const api = createBackend('local');
  const student = await api.call('student.create', { name: '页面测试学生', grade: 2 });
  const scope = page('scope', api); await scope.load();
  scope.setData({ semester: '测试学期', publisher: '测试目录', edition: '非正式教材', source: '测试构造', verified: true,
    units: [{ id: 'u1', name: '测试单元', skills: [{ id: 's1', name: '测试技能', knowledgePointIds: [] }] }] });
  await scope.save(); assert.equal(scope.data.error, ''); assert.equal(scope.data.newCatalog, false);
  scope.learned(event(['u1'])); await scope.save();
  const catalog = scope.data.catalog;
  const q = await api.call('question.create', { studentId: student._id, subject: 'math', questionText: '5 + 8 =' });
  const dashboard = page('dashboard', api); await dashboard.load();
  dashboard.pending(); assert.equal(dashboard.data.detail.length, 1);
  dashboard.selected(event([q._id])); dashboard.batch(); dashboard.chooseSkills(event(['s1']));
  dashboard.saveBatch();
  for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await api.call('question.detail', { questionId: q._id })).studyClassification.catalogId, catalog._id);
  dashboard.setData({ groupId: '' }); dashboard.paper();
  const url = dashboard.navigation.at(-1);
  const papers = page('papers', api); await papers.onLoad({ filter: url.split('filter=')[1] });
  assert.equal(papers.data.preview.questions.length, 1);
  papers.count(event('5')); assert.equal(papers.data.preview, null); assert.equal(papers.data.canPreview, true);
  await papers.refreshPreview(); await papers.create();
  assert.equal(papers.data.paper.questions[0]._id, q._id);
  await papers.startAttempt();
  assert.equal(papers.data.rows[0].resultIndex, 0);
  papers.changeResult(event('2', { index: 0 }));
  await papers.saveResults(event('', { submit: 'no' }));
  assert.equal((await api.call('dashboard.get', { studentId: student._id, subject: 'math' })).wrong, 0);
  await papers.saveResults(event('', { submit: 'yes' }));
  assert.equal(papers.data.submitted, true); assert.equal(papers.data.wrongCount, 1);
  assert.match(papers.data.attempts[0].label, /已提交/);
  papers.againWrong(); assert.match(decodeURIComponent(papers.navigation.at(-1)), /onlyQuestionIds/);
  papers.changeResult(event('1', { index: 0 })); await papers.saveResults(event('', { submit: 'yes' }));
  assert.equal((await api.call('dashboard.get', { studentId: student._id, subject: 'math' })).wrong, 0);
  const reopened = page('papers', api); await reopened.onLoad({ paperId: encodeURIComponent(papers.data.paper._id) });
  assert.equal(reopened.data.rows[0].resultIndex, 1);
});
test('V2 pages: feedback communicates local persistence and saves retry-safe feedback', async () => {
  const api = createBackend('local'); const feedback = page('feedback', api);
  assert.equal(feedback.data.local, true);
  feedback.message(event('测试反馈，不含学生身份')); await feedback.submit();
  assert.equal(feedback.data.message, ''); assert.equal(feedback.data.error, '');
  await api.call('feedback.create', { requestId: 'feedback_retry_test', message: '同一反馈' });
  await api.call('feedback.create', { requestId: 'feedback_retry_test', message: '同一反馈' });
  await assert.rejects(api.call('feedback.create', { requestId: 'feedback_retry_test', message: '改变内容' }), (e) => e.code === 'CONFLICT');
});
