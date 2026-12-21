const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const domain = require('../miniprogram/services/practice-domain');
const { error, requestId } = require('../miniprogram/services/image-domain');
const { input: photoInput } = require('./vision-adapter');
const photo = require('../miniprogram/services/photo-domain');
const knowledge = require('../miniprogram/services/knowledge-domain');
const studyAi = require('../miniprogram/services/study-ai');

function sourceFields(value) {
  if (!value || !['math', 'chinese'].includes(value.subject)
    || !Number.isInteger(value.grade) || value.grade < 1 || value.grade > 6
    || !Number.isInteger(value.version) || value.version < 1) {
    throw error('VALIDATION_ERROR', '原题的学科、年级或版本不正确');
  }
  const result = { subject: value.subject, grade: value.grade, version: value.version };
  const limits = { questionText: 5000, questionType: 30, chapter: 100, studentAnswer: 3000,
    correctAnswer: 3000, analysis: 5000, errorReason: 1000, knowledgePoints: 500 };
  Object.entries(limits).forEach(([key, max]) => {
    const text = value[key] === undefined ? '' : value[key];
    if (typeof text !== 'string' || text.length > max || key === 'questionText' && !text.trim()) {
      throw error('VALIDATION_ERROR', '原题字段格式或长度不正确');
    }
    result[key] = text;
  });
  if (value.knowledgePointIds !== undefined) Object.assign(result, knowledge.normalize(value, value.subject, { strict: true }));
  if (value.teachingContext) {
    result.teachingContext = studyAi.normalize(value.teachingContext);
    if (result.teachingContext.subject !== value.subject || !result.teachingContext.allowedSkillIds.length) throw error('VALIDATION_ERROR', '出题教材范围不正确');
  }
  return result;
}

function createService({ adapter, visionAdapter, directory }) {
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, 'tasks.json');
  const tasks = new Map(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []);
  const persist = () => {
    const temporary = `${file}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(Array.from(tasks)), { mode: 0o600 });
    fs.renameSync(temporary, file);
  };
  const publicTask = (task) => {
    const { fingerprint, ...result } = task;
    return JSON.parse(JSON.stringify(result));
  };
  // A restarted process cannot know whether the provider already charged a request.
  tasks.forEach((task) => {
    if (task.status === 'running') Object.assign(task, { status: 'failed', errorCode: 'AI_TASK_INTERRUPTED',
      error: '本地服务已重启，原任务未完成，请确认后重试', updatedAt: Date.now() });
  });
  persist();

  async function create(data, type = 'generation') {
    const id = requestId(data.requestId);
    const source = type === 'ocr' ? photoInput(data) : sourceFields(data.source);
    const options = type === 'ocr' ? {} : domain.generationOptions(data);
    const selected = type === 'ocr' ? visionAdapter : adapter;
    const key = type === 'ocr' ? `ocr:${id}` : id;
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify({ source, options })).digest('hex');
    const previous = tasks.get(key);
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw error('CONFLICT', '请求编号已用于其他出题内容');
      return publicTask(previous);
    }
    if (!selected || !selected.status().ready) {
      if (type === 'ocr') throw error('OCR_NOT_CONFIGURED', '请检查电脑端 OCR 配置；阿里识别需填写 ALIYUN_OCR_APPCODE，保存后重启服务');
      throw error('AI_NOT_CONFIGURED', '请先填写电脑端 AI 配置并重启本地服务');
    }
    const task = { requestId: id, fingerprint, type, provider: selected.status().provider,
      status: 'running', createdAt: Date.now(), updatedAt: Date.now() };
    tasks.set(key, task);
    try { persist(); } catch (failure) { tasks.delete(key); throw failure; }
    try {
      if (type === 'ocr') task.result = photo.result(await selected.recognize(source));
      else task.questions = domain.validateOutput(await selected.generate(source, options), source, options);
      Object.assign(task, { status: 'completed', updatedAt: Date.now() });
      persist();
    } catch (failure) {
      delete task.questions;
      delete task.result;
      const allowed = ['AI_NOT_CONFIGURED', 'AI_AUTH_FAILED', 'AI_RATE_LIMITED', 'AI_CONFIG_ERROR',
        'AI_PROVIDER_FAILED', 'AI_TIMEOUT', 'INVALID_AI_OUTPUT', 'UNSUPPORTED_GENERATION', 'OCR_EMPTY', 'OCR_TOO_LONG', 'FILE_INVALID',
        'OCR_NOT_CONFIGURED', 'OCR_AUTH_FAILED', 'OCR_RATE_LIMITED', 'PROVIDER_TIMEOUT', 'PROVIDER_FAILED'];
      Object.assign(task, { status: 'failed', errorCode: allowed.includes(failure.code) ? failure.code : 'AI_PROVIDER_FAILED',
        error: allowed.includes(failure.code) ? failure.message
          : type === 'ocr' ? '本地识别失败，请检查服务后重试' : '本地出题失败，请检查服务后重试', updatedAt: Date.now() });
      persist();
    }
    return publicTask(task);
  }

  return {
    async call(action, data = {}) {
      if (action === 'generation.config') return adapter.status();
      if (action === 'ocr.config') return visionAdapter ? visionAdapter.status() : { ready: false, provider: 'unconfigured' };
      if (action === 'generation.create') return create(data);
      if (action === 'ocr.recognize') return create(data, 'ocr');
      if (action === 'task.get' && ['generation', 'ocr'].includes(data.type)) {
        const id = requestId(data.requestId);
        const task = tasks.get(data.type === 'ocr' ? `ocr:${id}` : id);
        if (!task) throw error('NOT_FOUND', '任务不存在');
        return publicTask(task);
      }
      throw error('NOT_FOUND', '接口不存在');
    }
  };
}

module.exports = { createService, sourceFields };
