const test = require('node:test');
const assert = require('node:assert/strict');
const knowledge = require('../miniprogram/services/knowledge-domain');
const photo = require('../miniprogram/services/photo-domain');
const { createBackend } = require('./helpers/api-harness');
const add = 'MATH_ADD_020_CARRY';
const sub = 'MATH_SUB_020_BORROW';

test('knowledge catalog has unique identifiers, names and unambiguous aliases within each subject', () => {
  const ids = new Set();
  const terms = new Set();
  for (const point of knowledge.list()) {
    assert.match(point.id, /^(MATH|CHINESE)_[A-Z0-9_]+$/);
    assert.equal(ids.has(point.id), false);
    ids.add(point.id);
    assert.ok(point.domain && point.category && point.name);
    for (const term of [point.name, ...point.aliases]) {
      const key = `${point.subject}:${term}`;
      assert.equal(terms.has(key), false, key);
      terms.add(key);
    }
  }
});

test('knowledge normalization preserves primary order, canonicalizes names and rejects invalid user selections', () => {
  const result = knowledge.normalize({ knowledgePointIds: [sub, add, sub],
    knowledgePoints: 'wrong AI label', knowledgeReviewStatus: 'confirmed' }, 'math', { strict: true });
  assert.deepEqual(result.knowledgePointIds, [sub, add]);
  assert.equal(result.knowledgePoints, '20以内退位减法、20以内进位加法');
  assert.equal(result.knowledgeReviewStatus, 'confirmed');
  for (const ids of [['invented'], [add], null, 'not-array', [add, sub, add, sub, add]]) {
    const subject = ids && ids.length === 1 && ids[0] === add ? 'chinese' : 'math';
    assert.throws(() => knowledge.normalize({ knowledgePointIds: ids }, subject, { strict: true }),
      (error) => error.code === 'VALIDATION_ERROR');
  }
});

test('legacy knowledge matches exact names or aliases without guessing ambiguous concepts', () => {
  assert.deepEqual(knowledge.normalize({ knowledgePoints: '20以内进位加法' }, 'math').knowledgePointIds, [add]);
  assert.deepEqual(knowledge.normalize({ knowledgePoints: '乘法口诀' }, 'math').knowledgePointIds, ['MATH_MUL_TABLE']);
  for (const text of ['进位加法', '凑十法', '20以内进位加法、未收录的细分点']) {
    const result = knowledge.normalize({ knowledgePoints: text }, 'math');
    assert.deepEqual(result.knowledgePointIds, []);
    assert.equal(result.knowledgePoints, text);
    assert.equal(result.knowledgeReviewStatus, 'unclassified');
  }
});

test('AI knowledge remains pending and unknown/cross-subject IDs never discard recognized text', () => {
  const raw = { text: '5 + 8 =', fields: { subject: 'math', questionType: '计算题', chapter: '20以内加法',
    knowledgePointIds: [add], knowledgePoints: '随意名称', knowledgeReviewStatus: 'confirmed' } };
  const result = photo.result(raw);
  assert.equal(result.fields.knowledgeReviewStatus, 'pending');
  assert.equal(result.fields.knowledgePoints, '20以内进位加法');
  assert.deepEqual(photo.result(result), result);
  for (const ids of [['new-id'], ['CHINESE_PINYIN'], [add, 'new-id']]) {
    const rejected = photo.result({ ...raw, fields: { ...raw.fields, knowledgePointIds: ids } });
    assert.equal(rejected.text, '5 + 8 =');
    assert.deepEqual(rejected.fields.knowledgePointIds, []);
    assert.equal(rejected.fields.knowledgePoints, '随意名称');
    assert.equal(rejected.fields.knowledgeReviewStatus, 'unclassified');
    assert.deepEqual(photo.result(rejected), rejected);
  }
});

for (const mode of ['local', 'cloud']) {
  test(`${mode}: knowledge IDs survive save/reload, filter by ID, and never cross owners`, async () => {
    const api = createBackend(mode);
    const student = await api.call('student.create', { name: '分类学生', grade: 1 });
    const input = { studentId: student._id, subject: 'math', questionText: '5 + 8 =', knowledgePointIds: [add],
      knowledgePoints: 'AI自由名称', knowledgeReviewStatus: 'pending' };
    const question = await api.call('question.create', input);
    assert.equal(question.knowledgePoints, '20以内进位加法');
    assert.equal(question.knowledgeReviewStatus, 'pending');
    assert.equal((await api.call('question.list', { knowledgePointId: add })).length, 1);
    assert.equal((await api.call('question.list', { knowledgePointId: sub })).length, 0);
    const updated = await api.call('question.update', { ...question, questionId: question._id, knowledgeReviewStatus: 'confirmed',
      expectedVersion: question.version });
    assert.equal(updated.version, question.version);
    assert.equal((await api.call('question.detail', { questionId: question._id })).knowledgeReviewStatus, 'confirmed');
    const changed = await api.call('question.update', { ...updated, questionId: updated._id, knowledgePointIds: [sub], expectedVersion: updated.version });
    assert.equal(changed.version, updated.version + 1);
    assert.equal((await api.call('question.list', { knowledgePointId: add })).length, 0);
    await assert.rejects(api.call('question.create', { ...input, knowledgePointIds: ['CHINESE_PINYIN'] }),
      (error) => error.code === 'VALIDATION_ERROR');
    await api.call('question.create', { studentId: student._id, subject: 'math', questionText: '其他题', knowledgePoints: '未知知识点' });
    assert.equal((await api.call('question.list', { knowledgePointId: '__unclassified' })).length, 1);
    api.switchUser('other-user');
    assert.equal((await api.call('question.list', { knowledgePointId: sub })).length, 0);
  });
}

test('cloud knowledge filtering includes records beyond the first database page', async () => {
  const api = createBackend('cloud');
  const student = await api.call('student.create', { name: '分页学生', grade: 1 });
  for (let index = 0; index < 102; index += 1) {
    await api.call('question.create', { studentId: student._id, subject: 'math', questionText: `${index} + 8 =`,
      knowledgePointIds: index === 101 ? [sub] : [add] });
  }
  assert.equal((await api.call('question.list')).length, 102);
  assert.equal((await api.call('question.list', { knowledgePointId: sub })).length, 1);
});
