const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackend } = require('./helpers/api-harness');
const domain = require('../miniprogram/services/study-domain');
const catalogInput = { requestId: 'catalog_test', subject: 'math', grade: 2, volume: 'upper', publisher: '测试用出版社',
  edition: '仅用于自动化测试，不代表真实教材', source: '测试构造目录', verifiedAt: '2026-11-01', verified: true,
  units: [{ id: 'u1', name: '测试单元甲', skills: [{ id: 's1', name: '测试技能甲', knowledgePointIds: ['MATH_ADD_020_CARRY'] }] },
    { id: 'u2', name: '测试单元乙', skills: [{ id: 's2', name: '测试技能乙', knowledgePointIds: [] }] }] };
const code = (id) => (e) => e.code === id;
async function fixture(mode, learned = ['u1', 'u2']) {
  const api = createBackend(mode);
  const student = await api.call('student.create', { name: 'V2学生', grade: 2 });
  const catalog = await api.call('curriculum.save', catalogInput);
  const scope = await api.call('scope.save', { studentId: student._id, subject: 'math', semester: '测试学期', catalogId: catalog._id, learnedUnitIds: learned });
  const classification = (skillIds = ['s1'], status = 'confirmed') => ({ catalogId: catalog._id, semester: scope.semester,
    unitId: skillIds[0] === 's1' ? 'u1' : 'u2', skillIds, status, evidence: '测试题目证据' });
  const make = (overrides = {}) => api.call('question.create', { studentId: student._id, subject: 'math', questionText: '5 + 8 =',
    questionType: '计算题', correctAnswer: '13', analysis: '测试解析', knowledgePoints: '20以内进位加法',
    studyClassification: classification(), ...overrides });
  const filter = { studentId: student._id, subject: 'math' };
  return { api, student, catalog, scope, classification, make, filter };
}
async function paperFor(f, extra = {}) {
  const settings = { ...f.filter, count: 5, ...extra };
  const preview = await f.api.call('paper.preview', settings);
  return f.api.call('paper.create', { ...settings, previewToken: preview.previewToken, requestId: 'paper_test', questionIds: preview.questions.map((q) => q._id) });
}
for (const mode of ['local', 'cloud']) {
  test(`${mode} V2: isolated study scopes, all required skills, old questions and archived semesters`, async () => {
    const f = await fixture(mode, ['u1']);
    const a = await f.make();
    await f.make({ questionText: '综合题', studyClassification: f.classification(['s1', 's2']) });
    await f.make({ questionText: '未确认题', studyClassification: f.classification(['s1'], 'pending') });
    await f.make({ questionText: '旧题', studyClassification: undefined });
    let preview = await f.api.call('paper.preview', f.filter);
    assert.deepEqual(preview.questions.map((q) => q._id), [a._id]);
    const dashboard = await f.api.call('dashboard.get', f.filter);
    assert.equal(dashboard.total, 4); assert.equal(dashboard.pending, 2);
    assert.equal(dashboard.groups.reduce((n, g) => n + g.count, 0), 4);
    const student2 = await f.api.call('student.create', { name: '另一学生', grade: 2 });
    await f.api.call('scope.save', { studentId: student2._id, subject: 'math', semester: '测试学期', catalogId: f.catalog._id, learnedUnitIds: [] });
    assert.deepEqual((await f.api.call('scope.current', f.filter)).scope.learnedUnitIds, ['u1']);
    await f.api.call('scope.save', { ...f.filter, semester: '新学期', catalogId: f.catalog._id, learnedUnitIds: ['u1', 'u2'] });
    preview = await f.api.call('paper.preview', f.filter);
    assert.equal(preview.questions.length, 0);
    assert.equal((await f.api.call('scope.list', f.filter)).length, 2);
    assert.equal((await f.api.call('question.detail', { questionId: a._id })).studyClassification.semester, '测试学期');
  });
  test(`${mode} V2: catalog, classification and ownership validation`, async () => {
    const f = await fixture(mode);
    await assert.rejects(f.api.call('curriculum.save', { ...catalogInput, units: [{ id: 'u1', name: '重复', skills: [{ id: 'u1', name: '重复', knowledgePointIds: [] }] }] }), code('VALIDATION_ERROR'));
    await assert.rejects(f.make({ studyClassification: f.classification(['bad']) }), code('VALIDATION_ERROR'));
    await assert.rejects(f.api.call('scope.save', { ...f.filter, semester: '测试', catalogId: f.catalog._id, learnedUnitIds: ['bad'] }), code('VALIDATION_ERROR'));
    const q = await f.make(); const paper = await paperFor(f);
    f.api.switchUser('stranger');
    assert.equal((await f.api.call('curriculum.list')).length, 0);
    for (const [action, data] of [['scope.save', { ...f.filter, semester: '测试', catalogId: f.catalog._id }],
      ['paper.detail', { paperId: paper._id }], ['paper.attempt.list', { paperId: paper._id }],
      ['classification.batch', { ...f.filter, questionIds: [q._id], versions: { [q._id]: 1 }, confirm: true, studyClassification: f.classification() }]]) {
      await assert.rejects(f.api.call(action, data), code('NOT_FOUND'));
    }
  });
  test(`${mode} V2: batch classification validates all rows before changing any and suggests only catalog skills`, async () => {
    const f = await fixture(mode);
    const a = await f.make({ studyClassification: undefined }); const b = await f.make({ questionText: '乙题', studyClassification: undefined });
    const args = { ...f.filter, questionIds: [a._id, b._id], versions: { [a._id]: 1, [b._id]: 99 },
      studyClassification: f.classification(), confirm: true };
    await assert.rejects(f.api.call('classification.batch', args), code('CONFLICT'));
    assert.equal((await f.api.call('question.detail', { questionId: a._id })).studyClassification.status, 'unclassified');
    args.versions[b._id] = 1;
    const rows = await f.api.call('classification.batch', args);
    assert.equal(rows.length, 2); assert.equal(rows[0].version, 2);
    assert.equal((await f.api.call('classification.candidates', { ...f.filter, knowledgePointIds: ['MATH_ADD_020_CARRY'] })).candidates[0].id, 's1');
    assert.equal((await f.api.call('question.duplicates', { ...f.filter, questionText: '5+8=' })).length, 1);
  });
  test(`${mode} V2: paper snapshot survives edits/deletion; export templates share numbers and hide answers`, async () => {
    const f = await fixture(mode);
    const q = await f.make(); const paper = await paperFor(f);
    assert.equal((await paperFor(f))._id, paper._id);
    await f.api.call('question.update', { ...q, questionId: q._id, questionText: '后来编辑的题目', correctAnswer: '另一个答案', expectedVersion: 1 });
    await f.api.call('question.delete', { questionId: q._id });
    const saved = await f.api.call('paper.detail', { paperId: paper._id });
    assert.equal(saved.questions[0].questionText, '5 + 8 =');
    const practice = await f.api.call('export.create', { requestId: 'v2_export_practice', paperId: paper._id, studentId: f.student._id, template: 'practice' });
    const analysis = await f.api.call('export.create', { requestId: 'v2_export_analysis', paperId: paper._id, studentId: f.student._id, template: 'analysis' });
    assert.equal(practice.snapshot.paperNumber, analysis.snapshot.paperNumber);
    assert.equal(practice.snapshot.questions[0].questionText, analysis.snapshot.questions[0].questionText);
    assert.equal(practice.snapshot.questions[0].correctAnswer, undefined);
    assert.equal(practice.snapshot.questions[0].sourceFileId, undefined);
    assert.equal(analysis.snapshot.questions[0].correctAnswer, '13');
    const attempt = await f.api.call('paper.attempt.start', { paperId: paper._id, requestId: 'after_delete' });
    await f.api.call('paper.attempt.save', { attemptId: attempt._id, performedOn: '2026-11-01', results: ['wrong'], submit: true, expectedVersion: 1 });
    assert.equal((await f.api.call('dashboard.get', f.filter)).wrong, 0);
  });
  test(`${mode} V2: canonical three-question statistics, draft, retries, regrading and separate attempts`, async () => {
    const f = await fixture(mode);
    const a = await f.make(); await f.make({ questionText: '技能甲另一题' });
    await f.make({ questionText: '技能乙题目', studyClassification: f.classification(['s2']) });
    const paper = await paperFor(f);
    const results = paper.questions.map((q) => q._id === a._id ? 'wrong' : q.studyClassification.skillIds[0] === 's1' ? 'correct' : '');
    const attempt = await f.api.call('paper.attempt.start', { paperId: paper._id, requestId: 'batch_attempt_1' });
    assert.equal((await f.api.call('paper.attempt.start', { paperId: paper._id, requestId: 'batch_attempt_1' }))._id, attempt._id);
    assert.deepEqual(attempt.results, ['', '', '']);
    const data = { attemptId: attempt._id, performedOn: '2026-11-01', results, expectedVersion: 1, submit: false };
    const draft = await f.api.call('paper.attempt.save', data);
    assert.equal((await f.api.call('dashboard.get', f.filter)).wrong, 0);
    const submitted = await f.api.call('paper.attempt.save', { ...data, expectedVersion: draft.version, submit: true });
    await f.api.call('paper.attempt.save', { ...data, expectedVersion: draft.version, submit: true });
    const second = await f.api.call('paper.attempt.start', { paperId: paper._id, requestId: 'batch_attempt_2' });
    await f.api.call('paper.attempt.save', { ...data, attemptId: second._id, expectedVersion: 1, submit: true });
    let report = await f.api.call('dashboard.get', { ...f.filter, view: 'skill' });
    assert.equal(report.total, 3); assert.equal(report.wrong, 2); assert.equal(report.repeated, 1);
    assert.equal(report.groups.find((g) => g.id === 's1').count, 2);
    assert.equal(report.groups.find((g) => g.id === 's1').wrong, 2);
    assert.equal(report.groups.find((g) => g.id === 's2').wrong, 0);
    await f.api.call('paper.attempt.save', { ...data, results: results.map((r) => r === 'wrong' ? 'correct' : r), expectedVersion: submitted.version, submit: true });
    report = await f.api.call('dashboard.get', { ...f.filter, view: 'skill' });
    assert.equal(report.wrong, 1); assert.equal(report.repeated, 0);
    assert.equal(report.resultCounts.find((r) => r.id === 'correct').count, 3);
    assert.equal((await f.api.call('dashboard.get', { ...f.filter, from: '2026-11-02' })).wrong, 0);
  });
  test(`${mode} V2: scope changes, figure-dependent questions and explicit outside-range selection`, async () => {
    const f = await fixture(mode, []);
    const q = await f.make(); await f.make({ questionText: '如图求周长' });
    let preview = await f.api.call('paper.preview', f.filter);
    assert.equal(preview.questions.length, 0); assert.equal(preview.excluded.figure, 1);
    preview = await f.api.call('paper.preview', { ...f.filter, allowOutside: true });
    assert.equal(preview.questions.length, 1); assert.equal(preview.questions[0]._id, q._id);
    await assert.rejects(f.api.call('paper.create', { ...f.filter, previewToken: preview.previewToken, requestId: 'outside_scope_paper', allowOutside: true, questionIds: [q._id] }), code('VALIDATION_ERROR'));
    const paper = await f.api.call('paper.create', { ...f.filter, previewToken: preview.previewToken, requestId: 'outside_scope_paper', allowOutside: true, outsideConfirmed: true, questionIds: [q._id] });
    assert.equal(paper.questions.length, 1);
    const attempt = await f.api.call('paper.attempt.start', { paperId: paper._id, requestId: 'status_attempt_test' });
    for (const status of ['assisted', 'ungraded', 'not_done', '']) {
      const updated = await f.api.call('paper.attempt.save', { attemptId: attempt._id, performedOn: '2026-11-01', results: [status], expectedVersion: attempt.version, submit: true });
      attempt.version = updated.version;
      assert.equal((await f.api.call('dashboard.get', f.filter)).wrong, 0);
    }
  });
  test(`${mode} V2: preview rejects changed content/progress; retries and export are idempotent`, async () => {
    const f = await fixture(mode); const q = await f.make();
    const old = await f.api.call('paper.preview', f.filter);
    const input = { ...f.filter, requestId: 'stale_preview_test', previewToken: old.previewToken, questionIds: [q._id] };
    await f.api.call('question.update', { ...q, questionId: q._id, questionText: '6 + 8 =', expectedVersion: 1 });
    await assert.rejects(f.api.call('paper.create', input), code('CONFLICT'));
    const current = await f.api.call('paper.preview', f.filter);
    await f.api.call('scope.save', { ...f.filter, semester: f.scope.semester, catalogId: f.catalog._id, learnedUnitIds: ['u1'] });
    await assert.rejects(f.api.call('paper.create', { ...input, previewToken: current.previewToken }), code('CONFLICT'));
    const refreshed = await f.api.call('paper.preview', f.filter);
    const paper = await f.api.call('paper.create', { ...input, previewToken: refreshed.previewToken });
    await f.api.call('question.delete', { questionId: q._id });
    assert.equal((await f.api.call('paper.create', { ...input, previewToken: refreshed.previewToken }))._id, paper._id);
    await assert.rejects(f.api.call('student.delete', { studentId: f.student._id }), code('HAS_RELATED_DATA'));
    const args = { studentId: f.student._id, paperId: paper._id, template: 'practice', requestId: 'concurrent_v2_pdf' };
    const first = await f.api.call('export.create', args); const second = await f.api.call('export.create', args);
    assert.equal(first._id, second._id);
    const summary = await f.api.call('trial.summary');
    assert.equal(summary.steps.find((s) => s.step === 'paper.create').count, 1);
    assert.equal(summary.steps.find((s) => s.step === 'paper.export').count, 1);
  });
}
test('V2 dates and grouping separate recording dates, primary classification and generated results', () => {
  for (const value of ['2026-02-30', 'bad', '2026-99-99']) assert.throws(() => domain.date(value), code('VALIDATION_ERROR'));
  const questions = [{ _id: 'a', studentId: 's', subject: 'math', questionText: 'A', questionType: '计算题', createdAt: '2026-11-01T00:00:00Z' },
    { _id: 'b', studentId: 's', subject: 'math', questionText: 'B', createdAt: '2026-10-01T00:00:00Z' }];
  const records = [{ _id: 'r1', questionKind: 'original', questionId: 'b', performedOn: '2026-11-01', resultStatus: 'wrong', attemptId: 'batch', questionNumber: 1 },
    { _id: 'duplicate', questionKind: 'original', questionId: 'b', performedOn: '2026-11-01', resultStatus: 'wrong', attemptId: 'batch', questionNumber: 1 },
    { _id: 'r2', generatedQuestionId: 'g', submittedAt: '2026-11-01T00:00:00Z', resultStatus: 'wrong' }];
  const report = domain.aggregate({ questions, records, generated: [{ _id: 'g', sourceQuestionId: 'a' }] },
    { studentId: 's', subject: 'math', from: '2026-11-01', to: '2026-11-01', view: 'type' }, null, null);
  assert.equal(report.total, 1); assert.equal(report.wrong, 1); assert.equal(report.generatedWrong, 1); assert.equal(report.repeated, 0);
});
