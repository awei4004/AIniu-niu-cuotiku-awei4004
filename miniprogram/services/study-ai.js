const d = require('./study-domain');
const { error } = require('./image-domain');

function normalize(value) {
  if (!value) return null;
  if (!['math', 'chinese'].includes(value.subject) || !Number.isInteger(value.grade) || value.grade < 1 || value.grade > 6
    || !['upper', 'lower'].includes(value.volume) || !Array.isArray(value.skills) || !value.skills.length || value.skills.length > 900) {
    throw error('VALIDATION_ERROR', '教材上下文格式不正确');
  }
  const seen = new Set();
  const skills = value.skills.map((s) => {
    const id = d.text(s.id, '技能编号', 80);
    if (seen.has(id)) throw error('VALIDATION_ERROR', '教材技能编号重复');
    seen.add(id);
    return { id, name: d.text(s.name, '技能名称'), unitId: d.text(s.unitId, '单元编号', 80),
      unitName: d.text(s.unitName, '单元名称'), learned: s.learned === true };
  });
  const allowedSkillIds = d.ids(value.allowedSkillIds || [], 8);
  if (allowedSkillIds.some((id) => !skills.some((s) => s.id === id && s.learned))) throw error('VALIDATION_ERROR', '出题技能超出已学目录');
  return { subject: value.subject, grade: value.grade, volume: value.volume, publisher: d.text(value.publisher, '出版社'),
    edition: d.text(value.edition, '版次'), skills, allowedSkillIds };
}
function build(ctx, question) {
  if (!ctx || !ctx.scope || !ctx.catalog || !ctx.catalog.verified) return null;
  if (question && d.range(question, ctx.scope, ctx.catalog) !== 'learned') return null;
  const c = ctx.catalog;
  return normalize({ subject: c.subject, grade: c.grade, publisher: c.publisher, edition: c.edition, volume: c.volume,
    skills: d.skills(c).map((s) => ({ ...s, learned: ctx.scope.learnedUnitIds.includes(s.unitId) })),
    allowedSkillIds: question ? question.studyClassification.skillIds : [] });
}
function candidate(value, context) {
  if (!context || !value || !Array.isArray(value.skillIds) || !value.skillIds.length) return null;
  const selected = d.ids(value.skillIds, 8);
  if (selected.some((id) => !context.skills.some((s) => s.id === id))) throw error('INVALID_AI_OUTPUT', 'AI 返回的教材技能不在核对目录中');
  return { skillIds: selected, evidence: typeof value.evidence === 'string' ? value.evidence.slice(0, 500) : '', status: 'pending' };
}
const prompt = '如提供teachingContext，只能从其skills选择教材候选。核对题干全部必要技能，不因learned=false而漏选；不确定则返回空数组。额外在fields中返回textbookCandidate:{"skillIds":[],"evidence":"题干依据"}，只能作为待人工确认的候选，不能自行确认。';
module.exports = { normalize, build, candidate, prompt };
