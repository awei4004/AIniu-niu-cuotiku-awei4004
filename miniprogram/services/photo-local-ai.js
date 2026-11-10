const storage = require('../utils/storage');
const config = require('../config/env');
const rules = require('./image-domain');
const photo = require('./photo-domain');
const { request } = require('./local-http');
const study = require('./study-local');
const studyAi = require('./study-ai');

function findTask(user, data) {
  return storage.getTasks().find((task) => task.ownerId === user._id && task.type === 'ocr'
    && (data.taskId ? task._id === data.taskId : task.requestId === data.requestId));
}

function save(task, changes) {
  const next = Object.assign({}, task, changes, { updatedAt: Date.now() });
  storage.saveTasks(storage.getTasks().map((item) => item._id === task._id ? next : item));
  return next;
}

function accept(task, remote) {
  if (storage.ensureUser()._id !== task.ownerId) throw rules.error('NOT_FOUND', '识别任务不存在');
  if (!remote || remote.requestId !== task.requestId || remote.type !== 'ocr'
    || !['completed', 'running', 'failed'].includes(remote.status)) {
    throw rules.error('LOCAL_AI_UNREACHABLE', '本地识别响应异常，请查询原任务');
  }
  if (remote.status === 'running') return task;
  if (remote.status === 'failed') return save(task, { status: 'failed', errorCode: remote.errorCode, error: remote.error });
  const result = photo.result(remote.result);
  return save(task, { status: 'completed', provider: result.provider, result });
}

async function recognize(user, data) {
  const requestId = rules.requestId(data.requestId);
  const subject = rules.subject(data.subject);
  const grade = data.grade;
  if (!Number.isInteger(grade) || grade < 1 || grade > 6) throw rules.error('VALIDATION_ERROR', '请先选择学生');
  const file = storage.getFiles().find((item) => item._id === data.fileId && item.ownerId === user._id);
  if (!file) throw rules.error('NOT_FOUND', '原图不存在');
  if (file.status !== 'ready') throw rules.error('FILE_INVALID', '请先保存原图');
  let task = findTask(user, { requestId });
  if (task) {
    if (task.backend !== 'local-http' || task.fileId !== file._id || task.subject !== subject || task.grade !== grade || task.studentId !== data.studentId) {
      throw rules.error('CONFLICT', '识别编号已用于其他图片、学科或年级');
    }
    if (task.status !== 'running') return task;
  } else {
    const student = data.studentId ? storage.getStudents().find((s) => s._id === data.studentId && s.ownerId === user._id) : null;
    if (data.studentId && !student) throw rules.error('NOT_FOUND', '学生不存在');
    const ctx = student ? await study.call('scope.current', { studentId: student._id, subject }, user) : null;
    if (findTask(user, { requestId })) return recognize(user, data);
    task = { _id: storage.makeId('ocr'), ownerId: user._id, type: 'ocr', backend: 'local-http',
      studentId: data.studentId, teachingContext: studyAi.build(ctx),
      studyRef: ctx && ctx.scope ? { catalogId: ctx.scope.catalogId, semester: ctx.scope.semester, catalogVersion: ctx.scope.catalogVersion } : null,
      fileId: file._id, requestId, subject, grade, provider: 'openai-compatible', status: 'running',
      serverUrl: config.localAiBaseUrl, createdAt: Date.now() };
    storage.saveTasks([task].concat(storage.getTasks()));
  }
  try {
    const image = await new Promise((resolve, reject) => wx.getFileSystemManager().readFile({
      filePath: file.localPath, encoding: 'base64', success: (value) => resolve(value.data),
      fail: () => reject(rules.error('FILE_INVALID', '无法读取原图，请重新选择照片'))
    }));
    const remote = await request(task.serverUrl, 'ocr.recognize', { requestId, subject, grade,
      teachingContext: task.teachingContext,
      image: { base64: image, format: file.format, size: file.size } });
    return accept(task, remote);
  } catch (failure) {
    if (['FILE_INVALID', 'VALIDATION_ERROR', 'CONFLICT', 'AI_NOT_CONFIGURED', 'OCR_NOT_CONFIGURED', 'INVALID_AI_OUTPUT', 'OCR_EMPTY', 'OCR_TOO_LONG'].includes(failure.code)) {
      save(task, { status: 'failed', errorCode: failure.code, error: failure.message });
    }
    throw failure;
  }
}

async function getTask(user, data) {
  const task = findTask(user, data);
  if (!task) throw rules.error('NOT_FOUND', '识别任务不存在');
  if (task.status !== 'running') return task;
  return accept(task, await request(task.serverUrl, 'task.get', { type: 'ocr', requestId: task.requestId }));
}

module.exports = { recognize, getTask, findTask, enabled: () => Boolean(config.localAiBaseUrl),
  status: () => request(config.localAiBaseUrl, 'ocr.config') };
