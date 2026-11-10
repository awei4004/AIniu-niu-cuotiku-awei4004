const { error } = require('./image-domain');
const knowledge = require('./knowledge-domain');
const questionTypes = ['选择题', '填空题', '计算题', '应用题', '阅读题', '作文题', '其他'];

function result(value) {
  if (!value || typeof value.text !== 'string') throw error('INVALID_AI_OUTPUT', '识别结果缺少文字字段，请核对接口配置');
  if (!value.text.trim()) throw error('OCR_EMPTY', '未识别到文字，请换一张清晰照片或手动录入');
  if (value.text.length > 5000) throw error('OCR_TOO_LONG', '识别文字超过 5000 字，请裁剪到单道题后重试');
  const provider = value.provider === 'aliyun-market' ? 'aliyun-market' : 'openai-compatible';
  const warning = typeof value.warning === 'string' ? value.warning.slice(0, 300) : '';
  if (provider === 'aliyun-market' && value.fields === null) {
    return { text: value.text.trim(), fields: null, provider, warning };
  }
  const fields = value.fields;
  if (!fields || !['math', 'chinese'].includes(fields.subject) || !questionTypes.includes(fields.questionType)) {
    throw error('INVALID_AI_OUTPUT', '识别结果缺少有效的学科或题型，请重试');
  }
  const clean = { subject: fields.subject, questionType: fields.questionType };
  Object.entries({ chapter: 100, knowledgePoints: 500 }).forEach(([key, limit]) => {
    if (typeof fields[key] !== 'string' || fields[key].length > limit) {
      throw error('INVALID_AI_OUTPUT', '知识点分类格式不正确，请重试');
    }
    clean[key] = fields[key].trim();
  });
  const classified = knowledge.normalize(fields, fields.subject);
  Object.assign(clean, classified);
  if (fields.textbookCandidate && Array.isArray(fields.textbookCandidate.skillIds)) {
    const selected = fields.textbookCandidate.skillIds;
    if (selected.length <= 8 && selected.every((id) => typeof id === 'string' && id.length <= 80)) {
      clean.textbookCandidate = { skillIds: [...new Set(selected)], status: 'pending',
        evidence: typeof fields.textbookCandidate.evidence === 'string' ? fields.textbookCandidate.evidence.slice(0, 500) : '' };
    }
  }
  return { text: value.text.trim(), fields: clean, provider, warning };
}

module.exports = { result, questionTypes };
