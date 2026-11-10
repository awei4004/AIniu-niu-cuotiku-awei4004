const { error } = require('./image-domain');
const knowledge = require('./knowledge-domain');
const reasons = [
  { id: 'calculation', name: '计算步骤或计算失误' }, { id: 'reading', name: '读题遗漏' },
  { id: 'concept', name: '概念混淆' }, { id: 'method', name: '方法不熟' }, { id: 'other', name: '其他' }
];
const results = [
  { id: '', name: '未填写' }, { id: 'correct', name: '独立答对' }, { id: 'wrong', name: '答错' },
  { id: 'assisted', name: '提示后完成' }, { id: 'not_done', name: '未做' }, { id: 'ungraded', name: '待判' }
];
const rangeLabels = { learned: '本学期已学', unlearned: '本学期未学', other: '其他学期', unknown: '范围待确认' };
function text(value, name, max = 100) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw error('VALIDATION_ERROR', `${name}不能为空或超过${max}字`);
  return value.trim();
}
function ids(value, max = 100) {
  if (!Array.isArray(value) || value.length > max || value.some((id) => typeof id !== 'string' || !id || id.length > 100)) {
    throw error('VALIDATION_ERROR', '编号列表不正确');
  }
  return [...new Set(value)];
}
function date(value) {
  const time = typeof value === 'string' ? new Date(`${value}T00:00:00Z`) : new Date(NaN);
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(time.getTime())
    || time.toISOString().slice(0, 10) !== value) throw error('VALIDATION_ERROR', '请选择有效日期');
  return value;
}
function dateOf(value) {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '';
  return new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}
function catalogFields(data) {
  if (!['math', 'chinese'].includes(data.subject) || !Number.isInteger(data.grade) || data.grade < 1 || data.grade > 6
    || !['upper', 'lower'].includes(data.volume)) throw error('VALIDATION_ERROR', '教材学科、年级或上下册不正确');
  if (!Array.isArray(data.units) || !data.units.length || data.units.length > 30) throw error('VALIDATION_ERROR', '请填写1至30个单元');
  const seen = new Set();
  const units = data.units.map((unit) => {
    const id = text(unit.id, '单元编号', 80);
    if (seen.has(id)) throw error('VALIDATION_ERROR', '单元或技能编号重复');
    seen.add(id);
    if (!Array.isArray(unit.skills) || !unit.skills.length || unit.skills.length > 30) throw error('VALIDATION_ERROR', '每个单元需1至30个具体技能');
    return { id, name: text(unit.name, '单元名称'), skills: unit.skills.map((skill) => {
      const skillId = text(skill.id, '技能编号', 80);
      if (seen.has(skillId)) throw error('VALIDATION_ERROR', '单元或技能编号重复');
      seen.add(skillId);
      const mapped = ids(skill.knowledgePointIds || [], 4);
      knowledge.normalize({ knowledgePointIds: mapped }, data.subject, { strict: true });
      return { id: skillId, name: text(skill.name, '技能名称'), knowledgePointIds: mapped };
    }) };
  });
  return { subject: data.subject, grade: data.grade, volume: data.volume, publisher: text(data.publisher, '出版社'),
    edition: text(data.edition, '具体版次'), source: text(data.source, '核对来源', 500),
    verifiedAt: date(data.verifiedAt), verified: data.verified === true, units };
}
function skills(catalog) {
  return catalog ? catalog.units.flatMap((unit) => unit.skills.map((skill) => ({ ...skill, unitId: unit.id, unitName: unit.name }))) : [];
}
function classification(value, catalog) {
  if (!value || !value.catalogId) return { catalogId: '', semester: '', unitId: '', skillIds: [], status: 'unclassified', evidence: '' };
  if (!catalog || catalog._id !== value.catalogId || !catalog.verified) throw error('VALIDATION_ERROR', '教材目录尚未核对或不存在');
  const selected = ids(value.skillIds || [], 8);
  const available = skills(catalog);
  if (!selected.length || selected.some((id) => !available.some((skill) => skill.id === id))
    || !catalog.units.some((unit) => unit.id === value.unitId)
    || available.find((skill) => skill.id === selected[0]).unitId !== value.unitId) throw error('VALIDATION_ERROR', '主要单元或必要技能不正确');
  return { catalogId: catalog._id, catalogVersion: catalog.version, semester: text(value.semester, '学期', 40),
    unitId: value.unitId, skillIds: selected, status: value.status === 'confirmed' ? 'confirmed' : 'pending',
    evidence: typeof value.evidence === 'string' ? value.evidence.slice(0, 500) : '' };
}
function range(question, scope, catalog) {
  const c = question.studyClassification;
  if (!scope || !catalog || !catalog.verified || !c || c.status !== 'confirmed' || !c.catalogId || !c.semester) return 'unknown';
  if (c.catalogId !== scope.catalogId || c.semester !== scope.semester) return 'other';
  if (c.catalogVersion !== catalog.version || scope.catalogVersion !== catalog.version) return 'unknown';
  const required = c.skillIds || [];
  const available = skills(catalog);
  if (!required.length || required.some((id) => !available.some((s) => s.id === id))) return 'unknown';
  return required.every((id) => scope.learnedUnitIds.includes(available.find((s) => s.id === id).unitId)) ? 'learned' : 'unlearned';
}
function questionExtras(data) {
  const reason = reasons.some((r) => r.id === data.errorCategory) ? data.errorCategory : '';
  return { studyClassification: data.studyClassification || { status: 'unclassified' },
    errorCategory: reason, errorCategoryConfirmed: !!reason && data.errorCategoryConfirmed === true,
    requiresFigure: data.requiresFigure === true || /(?:如图|下图|看图|图中|图形中)/.test(data.questionText || ''),
    figureIndependentConfirmed: data.figureIndependentConfirmed === true };
}
function filtered(questions, data) {
  return questions.filter((q) => !q.deletedAt && (!data.studentId || q.studentId === data.studentId)
    && (!data.subject || q.subject === data.subject));
}
function inDates(day, data) {
  return !!day && (!data.from || day >= data.from) && (!data.to || day <= data.to);
}
function groupKey(q, view, scope, catalog) {
  const c = q.studyClassification;
  if (view === 'type') return q.questionType || '待确认';
  if (view === 'reason') return q.errorCategoryConfirmed ? q.errorCategory : '待确认';
  if (!c || c.status !== 'confirmed' || range(q, scope, catalog) === 'unknown') return '待确认';
  if (range(q, scope, catalog) === 'other') return '其他范围';
  return view === 'unit' ? c.unitId : (c.skillIds[0] || '待确认');
}
function aggregate({ questions, records, generated }, data, scope, catalog) {
  const active = filtered(questions, data);
  const visible = active.filter((q) => inDates(dateOf(q.createdAt), data));
  const byId = new Map(active.map((q) => [q._id, q]));
  const generatedMap = new Map(generated.map((q) => [q._id, q]));
  const unique = new Map();
  records.filter((r) => r.status !== 'draft' && inDates(r.performedOn || dateOf(r.submittedAt), data)).forEach((r) => {
    const original = r.questionKind === 'original' ? r.questionId : (generatedMap.get(r.generatedQuestionId) || {}).sourceQuestionId;
    if (!byId.has(original)) return;
    const key = r.attemptId ? `${r.attemptId}:${r.questionNumber}` : (r.submissionId || r._id);
    unique.set(key, { ...r, original });
  });
  const valid = [...unique.values()];
  const wrong = valid.filter((r) => r.questionKind === 'original' && r.resultStatus === 'wrong');
  const wrongCounts = new Map();
  wrong.forEach((r) => wrongCounts.set(r.original, (wrongCounts.get(r.original) || 0) + 1));
  const names = new Map([...(catalog ? catalog.units : []), ...skills(catalog), ...reasons].map((s) => [s.id, s.name]));
  const groups = new Map();
  const bucket = (q) => {
    const id = groupKey(q, data.view || 'unit', scope, catalog);
    if (!groups.has(id)) groups.set(id, { id, name: names.get(id) || id, questionIds: [], wrong: 0, generatedWrong: 0, attempts: 0 });
    return groups.get(id);
  };
  visible.forEach((q) => bucket(q).questionIds.push(q._id));
  valid.forEach((r) => {
    const g = bucket(byId.get(r.original));
    if (!['unfilled', 'not_done', ''].includes(r.resultStatus)) g.attempts += 1;
    if (r.resultStatus === 'wrong') { if (r.questionKind === 'original') g.wrong += 1; else g.generatedWrong += 1; }
  });
  return { total: visible.length,
    pending: visible.filter((q) => range(q, scope, catalog) === 'unknown').length,
    wrong: wrong.length, repeated: [...wrongCounts.values()].filter((n) => n >= 2).length,
    generatedWrong: valid.filter((r) => r.questionKind !== 'original' && r.resultStatus === 'wrong').length,
    resultCounts: results.map((r) => ({ ...r, count: valid.filter((v) => v.questionKind === 'original'
      && v.resultStatus === (r.id || 'unfilled')).length })),
    groups: [...groups.values()].map((g) => ({ ...g, count: g.questionIds.length })).sort((a, b) => b.count - a.count),
    questions: visible.map((q) => ({ ...q, rangeStatus: range(q, scope, catalog), rangeLabel: rangeLabels[range(q, scope, catalog)],
      groupId: groupKey(q, data.view || 'unit', scope, catalog) })) };
}
module.exports = { reasons, results, rangeLabels, text, ids, date, dateOf, catalogFields, skills,
  classification, range, questionExtras, filtered, inDates, groupKey, aggregate };
