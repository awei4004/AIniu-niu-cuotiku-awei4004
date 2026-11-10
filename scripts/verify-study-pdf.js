const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { PDFDocument } = require('pdf-lib');
const { createBackend } = require('../tests/helpers/api-harness');
const { renderLocal, fixture } = require('../tests/helpers/pdf-fixture');
const renderer = require('../cloudfunctions/api/pdf-renderer');

async function main() {
  const api = createBackend('local');
  const student = await api.call('student.create', { name: '打印验收样本', grade: 2 });
  const catalog = await api.call('curriculum.save', { requestId: 'pdf_test_catalog', subject: 'math', grade: 2, volume: 'upper',
    publisher: '自动化测试目录', edition: '非实际教材', source: '仅用于验证排版与快照', verifiedAt: '2026-11-03', verified: true,
    units: [{ id: 'u1', name: '测试单元', skills: [{ id: 's1', name: '测试加法技能', knowledgePointIds: [] }] }] });
  await api.call('scope.save', { studentId: student._id, subject: 'math', semester: '测试学期', catalogId: catalog._id, learnedUnitIds: ['u1'] });
  for (let n = 1; n <= 5; n += 1) await api.call('question.create', { studentId: student._id, subject: 'math',
    questionText: `${n + 5} + 8 =`, questionType: '计算题', correctAnswer: String(n + 13), studentAnswer: '旧答案不应进入练习版', analysis: '把个位相加，注意进位。',
    studyClassification: { catalogId: catalog._id, semester: '测试学期', unitId: 'u1', skillIds: ['s1'], status: 'confirmed' } });
  const filter = { studentId: student._id, subject: 'math', count: 5 };
  const preview = await api.call('paper.preview', filter);
  const paper = await api.call('paper.create', { ...filter, requestId: 'pdf_test_paper', title: '纸上复习排版验收', previewToken: preview.previewToken,
    questionIds: preview.questions.map((q) => q._id) });
  const output = path.resolve(__dirname, '../output/pdf');
  const scratch = path.resolve(__dirname, '../tmp/pdfs');
  fs.mkdirSync(output, { recursive: true }); fs.mkdirSync(scratch, { recursive: true });
  const { imageBytes } = fixture('practice');
  for (const template of ['practice', 'analysis']) {
    const task = await api.call('export.create', { requestId: `pdf_v2_${template}`, paperId: paper._id, studentId: student._id, template, answerLines: 6 });
    if (template === 'practice') task.snapshot.questions.forEach((q) => {
      assert.equal(q.correctAnswer, undefined); assert.equal(q.studentAnswer, undefined); assert.equal(q.analysis, undefined);
    });
    assert.equal(task.snapshot.paperNumber, paper._id);
    for (const [mode, result] of [['cloud', await renderer.render(task.snapshot, {})], ['local', await renderLocal(task.snapshot, imageBytes)]]) {
      const pdf = await PDFDocument.load(result.bytes);
      assert.equal(pdf.getPageCount(), result.pageCount);
      for (const page of pdf.getPages()) {
        assert.ok(Math.abs(page.getWidth() - 595.28) < 1); assert.ok(Math.abs(page.getHeight() - 841.89) < 1);
      }
      const target = path.join(mode === 'cloud' ? output : scratch, `v2-${template}-${mode}.pdf`);
      fs.writeFileSync(target, result.bytes);
      console.log(`${mode}/${template}: ${result.pageCount} A4 pages; ${target}`);
    }
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
