const test = require('node:test');
const assert = require('node:assert/strict');
const studyAi = require('../miniprogram/services/study-ai');
const { createVisionAdapter } = require('../local-server/vision-adapter');
const { createAdapter } = require('../cloudfunctions/api/ai-adapter');
const domain = require('../miniprogram/services/practice-domain');
const env = { AI_PROVIDER: 'openai-compatible', AI_BASE_URL: 'https://example.test/v1', AI_MODEL: 'test-model', AI_API_KEY: 'secret' };
const context = { subject: 'math', grade: 2, volume: 'upper', publisher: '测试目录', edition: '非正式教材',
  skills: [{ id: 's1', name: '测试技能', unitId: 'u1', unitName: '测试单元', learned: true },
    { id: 's2', name: '未学技能', unitId: 'u2', unitName: '测试单元乙', learned: false }], allowedSkillIds: ['s1'] };
const response = (value) => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }] });
const code = (value) => (e) => e.code === value;
test('V2 AI context excludes identity and validates allowed skills', () => {
  const clean = studyAi.normalize({ ...context, name: 'private-name', studentId: 'private-student', apiKey: 'private-key' });
  assert.equal(JSON.stringify(clean).includes('private'), false);
  assert.throws(() => studyAi.normalize({ ...context, allowedSkillIds: ['s2'] }), code('VALIDATION_ERROR'));
  assert.throws(() => studyAi.candidate({ skillIds: ['invented'] }, clean), code('INVALID_AI_OUTPUT'));
  assert.equal(studyAi.candidate({ skillIds: ['s2'], evidence: '综合题涉及未学技能' }, clean).status, 'pending');
});
test('V2 vision sends verified teaching context and discards foreign skill IDs without losing text', async () => {
  let outgoing; let skillIds = ['s1'];
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  const adapter = createVisionAdapter({ env, send: async (r) => {
    outgoing = JSON.parse(r.body);
    return response({ text: '5 + 8 =', fields: { subject: 'math', questionType: '计算题', chapter: '', knowledgePoints: '', textbookCandidate: { skillIds, evidence: '加法算式' } } });
  } });
  const data = { subject: 'math', grade: 2, teachingContext: { ...context, name: 'private-name' },
    image: { base64: bytes.toString('base64'), format: 'png', size: bytes.length } };
  const result = await adapter.recognize(data);
  assert.deepEqual(result.fields.textbookCandidate.skillIds, ['s1']);
  assert.equal(result.fields.textbookCandidate.status, 'pending');
  assert.equal(JSON.stringify(outgoing).includes('private-name'), false);
  assert.equal(JSON.parse(outgoing.messages[1].content[0].text).teachingContext.skills[1].learned, false);
  skillIds = ['invented'];
  const invalid = await adapter.recognize(data);
  assert.equal(invalid.text, '5 + 8 ='); assert.equal(invalid.fields.textbookCandidate, null); assert.ok(invalid.warning);
});
test('V2 generation validates declared skills and exact arithmetic while preserving pending review', async () => {
  const source = { subject: 'math', grade: 2, questionText: '5 + 8 =', teachingContext: context };
  const item = { questionText: '6 + 8 =', correctAnswer: '14', analysis: '6加8等于14。', knowledgePoints: '测试技能',
    questionType: '计算题', difficulty: 'normal', answerType: 'objective', studySkillIds: ['s1'] };
  const options = { count: 1, difficulty: 'normal' };
  let candidate = item; let outgoing;
  const adapter = createAdapter({ env, send: async (r) => { outgoing = JSON.parse(r.body); return response({ questions: [candidate] }); } });
  const result = domain.validateOutput(await adapter.generate(source, options), source, options);
  assert.equal(result[0].studyReviewStatus, 'pending');
  assert.deepEqual(JSON.parse(outgoing.messages[1].content).source.teachingContext.allowedSkillIds, ['s1']);
  for (const data of [{ studySkillIds: ['s2'] }, { studySkillIds: ['invented'] }, { studySkillIds: undefined }, { correctAnswer: '15' }]) {
    candidate = { ...item, ...data };
    await assert.rejects(adapter.generate(source, options), code('INVALID_AI_OUTPUT'));
  }
});
