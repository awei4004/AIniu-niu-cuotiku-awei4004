const catalog = require('./knowledge-catalog');
const { error } = require('./image-domain');

function list(subject) {
  return catalog.points.filter((point) => !subject || point.subject === subject);
}

function normalize(value, subject, { strict = false } = {}) {
  const text = typeof value.knowledgePoints === 'string' ? value.knowledgePoints.trim().slice(0, 500) : '';
  const available = list(subject);
  const explicit = value.knowledgePointIds !== undefined;
  const supplied = value.knowledgePointIds;
  if (strict && explicit && (!Array.isArray(supplied) || supplied.length > 4
    || supplied.some((id) => !available.some((point) => point.id === id)))) {
    throw error('VALIDATION_ERROR', '请选择当前学科目录中的知识点，最多4项');
  }
  // Historical text matches only exact names/aliases, never broad substring guesses.
  const tokens = text.split(/[、,，;；\n]/).map((item) => item.trim()).filter(Boolean);
  const matched = explicit
    ? (Array.isArray(supplied) ? [...new Set(supplied)].map((id) => available.find((point) => point.id === id)).filter(Boolean) : [])
    : available.filter((point) => tokens.some((token) => token === point.name || point.aliases.includes(token)));
  const ids = matched.slice(0, 4).map((point) => point.id);
  const canonical = matched.slice(0, 4).map((point) => point.name).join('、');
  const resolved = explicit ? Array.isArray(supplied) && supplied.length > 0
    && supplied.every((id) => ids.includes(id))
    : tokens.length > 0 && tokens.every((token) => matched.some((point) => point.name === token || point.aliases.includes(token)))
      && matched.length <= 4;
  return {
    knowledgePointIds: resolved ? ids : [],
    knowledgePoints: resolved ? canonical : text,
    knowledgeReviewStatus: !ids.length || !resolved ? 'unclassified'
      : value.knowledgeReviewStatus === 'confirmed' && strict ? 'confirmed' : 'pending',
    knowledgeCatalogVersion: catalog.version
  };
}

function matches(question, id) {
  if (id === '__unclassified') return !normalize(question, question.subject).knowledgePointIds.length;
  return !id || normalize(question, question.subject).knowledgePointIds.includes(id);
}

function prompt() {
  return '知识点必须从以下项目目录选取，返回knowledgePointIds数组（最多4项），knowledgePoints填对应标准名称。'
    + '不能匹配时返回空数组，保留可读描述，不编造编号。首项为主要知识点，不因学生年级猜测知识点。目录：'
    + JSON.stringify(catalog.points.map(({ id, subject, domain, category, name }) => ({ id, subject, domain, category, name })));
}

module.exports = { list, normalize, matches, prompt, version: catalog.version };
