const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function page(name, api, images = {}, confirm = true) {
  let definition;
  const memory = new Map();
  const modals = [];
  const context = {
    require(id) {
      if (id.endsWith('/api')) return api;
      if (id.endsWith('/image-client')) return images;
      if (id.endsWith('/storage')) return { makeId: () => 'upload_page_test' };
      if (id.endsWith('/knowledge-domain')) return require('../miniprogram/services/knowledge-domain');
      if (id.endsWith('/study-domain')) return require('../miniprogram/services/study-domain');
      throw new Error(id);
    },
    Page(value) { definition = value; },
    wx: { showModal: (options) => { modals.push(options); options.success({ confirm }); },
      getStorageSync: (key) => memory.get(key), setStorageSync: (key, value) => memory.set(key, value),
      removeStorageSync: (key) => memory.delete(key) }
  };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, `../miniprogram/pages/questions/${name}.js`), 'utf8'), context);
  return Object.assign({}, definition, { data: structuredClone(definition.data), memory, modals,
    setData(patch) { Object.assign(this.data, patch); } });
}
const errorEvent = (src) => ({ currentTarget: { dataset: { src } } });
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('knowledge form: select, remove, confirm and clear when switching subjects', () => {
  const form = page('form', {});
  form.setData({ subjectIndex: 1 });
  form.refreshKnowledge();
  const index = form.data.knowledgeOptions.findIndex((point) => point.id === 'MATH_ADD_020_CARRY');
  form.selectKnowledge({ detail: { value: index } });
  assert.equal(form.data.knowledgePoints, '20以内进位加法');
  assert.equal(form.data.knowledgeReviewStatus, 'confirmed');
  form.setData({ knowledgeReviewStatus: 'pending' });
  form.confirmKnowledge();
  assert.equal(form.data.knowledgeReviewStatus, 'confirmed');
  form.removeKnowledge({ currentTarget: { dataset: { id: 'MATH_ADD_020_CARRY' } } });
  assert.equal(form.data.knowledgePointIds.length, 0);
  form.selectKnowledge({ detail: { value: index } });
  form.onSubjectChange({ detail: { value: 0 } });
  assert.equal(form.data.knowledgePointIds.length, 0);
  assert.equal(form.data.selectedKnowledge.length, 0);
  assert.equal(form.data.knowledgePoints, '');
});

test('knowledge form: applying AI classification requires a separate classification confirmation', () => {
  const form = page('form', {});
  form.acceptTask({ _id: 'classified-task', status: 'completed', result: { text: '5 + 8 =',
    fields: { subject: 'math', questionType: '计算题', chapter: '', knowledgePoints: '20以内进位加法',
      knowledgePointIds: ['MATH_ADD_020_CARRY'], knowledgeReviewStatus: 'pending' } } });
  form.applyOcr();
  assert.equal(form.data.knowledgeReviewStatus, 'pending');
  assert.equal(form.data.selectedKnowledge[0].id, 'MATH_ADD_020_CARRY');
  form.confirmKnowledge();
  assert.equal(form.data.knowledgeReviewStatus, 'confirmed');
  form.changeOcrField({ currentTarget: { dataset: { field: 'knowledgePoints' } }, detail: { value: '手动描述' } });
  assert.equal(form.data.ocrFields.knowledgePointIds.length, 0);
});

test('knowledge list: counts overlap across topics and filtering retains unclassified records', async () => {
  const questions = [
    { _id: 'a', subject: 'math', questionText: '5 + 8 =', knowledgePointIds: ['MATH_ADD_020_CARRY'], mastery: 'new' },
    { _id: 'b', subject: 'math', questionText: '综合题', knowledgePointIds: ['MATH_ADD_020_CARRY', 'MATH_SUB_020_BORROW'], mastery: 'mastered' },
    { _id: 'c', subject: 'math', questionText: '待整理', knowledgePoints: '未匹配的知识点', mastery: 'new' }
  ];
  const list = page('index', { call: async () => questions });
  await list.loadQuestions();
  assert.equal(list.data.totalCount, 3);
  assert.equal(list.data.knowledgeFilters.find((point) => point.id === 'MATH_ADD_020_CARRY').label, '20以内进位加法（2）');
  list.setData({ knowledgePointId: 'MATH_SUB_020_BORROW' });
  await list.loadQuestions();
  assert.equal(list.data.totalCount, 1);
  assert.equal(list.data.questions[0]._id, 'b');
  list.setData({ knowledgePointId: '__unclassified' });
  await list.loadQuestions();
  assert.equal(list.data.questions[0]._id, 'c');
});

const photoResult = { _id: 'ocr_photo_task', status: 'completed', result: { provider: 'openai-compatible',
  text: '23 × 14 =', fields: { subject: 'math', questionType: '计算题', chapter: '两位数乘法', knowledgePoints: '乘法进位' } } };

test('image form: editable photo classification fills matching fields while preserving answers and analysis', () => {
  const form = page('form', {});
  form.setData({ sourceFileId: 'photo-file', studentAnswer: '332', correctAnswer: '322',
    errorReason: '漏进位', analysis: '已有讲解' });
  form.acceptTask(photoResult);
  assert.equal(form.data.questionText, '');
  assert.equal(form.data.knowledgePoints, '');
  assert.equal(form.data.candidateSubjectIndex, 1);
  form.changeOcrField({ currentTarget: { dataset: { field: 'knowledgePoints' } }, detail: { value: '笔算乘法、进位' } });
  form.changeOcrText({ detail: { value: '23 × 14 =（用竖式计算）' } });
  form.applyOcr();
  assert.equal(form.data.questionText, '23 × 14 =（用竖式计算）');
  assert.equal(form.data.knowledgePoints, '笔算乘法、进位');
  assert.equal(form.data.chapter, '两位数乘法');
  assert.equal(form.data.subjectIndex, 1);
  assert.equal(form.data.questionTypes[form.data.questionTypeIndex], '计算题');
  assert.equal(form.data.ocrTaskId, 'ocr_photo_task');
  assert.equal(form.data.ocrReviewed, true);
  assert.equal(form.data.studentAnswer, '332');
  assert.equal(form.data.correctAnswer, '322');
  assert.equal(form.data.errorReason, '漏进位');
  assert.equal(form.data.analysis, '已有讲解');
});

test('image form: cancelling classification replacement preserves original content', () => {
  const form = page('form', {}, {}, false);
  form.setData({ sourceFileId: 'photo-file', questionText: '原题', knowledgePoints: '手动分类', chapter: '原章节' });
  form.acceptTask(photoResult);
  form.applyOcr();
  assert.equal(form.modals.length, 1);
  assert.equal(form.data.questionText, '原题');
  assert.equal(form.data.knowledgePoints, '手动分类');
  assert.equal(form.data.chapter, '原章节');
  assert.equal(form.data.ocrReviewed, false);
});

test('image form: plain OCR still applies text without clearing existing classification', () => {
  const form = page('form', {});
  form.setData({ knowledgePoints: '手动分类', chapter: '原章节' });
  form.acceptTask({ ...photoResult, result: { text: '1 + 2 =', provider: 'tencent' } });
  form.applyOcr();
  assert.equal(form.data.questionText, '1 + 2 =');
  assert.equal(form.data.knowledgePoints, '手动分类');
  assert.equal(form.data.chapter, '原章节');
});

test('image form: Aliyun OCR text is usable with a classification warning and preserves manual knowledge points', () => {
  const form = page('form', {});
  form.setData({ knowledgePoints: '手动分类', chapter: '原章节' });
  form.acceptTask({ ...photoResult, result: { text: '23 + 14 =', fields: null,
    provider: 'aliyun-market', warning: 'AI 分类暂不可用，请手动补充知识点。' } });
  assert.equal(form.data.ocrWarning, 'AI 分类暂不可用，请手动补充知识点。');
  assert.equal(form.data.candidateProvider, 'aliyun-market');
  form.applyOcr();
  assert.equal(form.data.questionText, '23 + 14 =');
  assert.equal(form.data.knowledgePoints, '手动分类');
  assert.equal(form.data.chapter, '原章节');
  assert.equal(form.data.ocrReviewed, true);
});

test('image form: local recognition includes selected grade, recovers lost responses, and clears terminal failures', async () => {
  const requests = [];
  let online = false;
  const form = page('form', { call: async (action, data) => {
    requests.push({ action, data });
    if (!online) throw Object.assign(new Error('connection lost'), { code: 'LOCAL_AI_UNREACHABLE' });
    return photoResult;
  } });
  form.setData({ sourceFileId: 'photo-file', photoAiMode: true, students: [{ grade: 4 }], ocrFields: photoResult.result.fields });
  form.recognizeImage();
  await settle();
  assert.equal(form.data.ocrUncertain, true);
  assert.match(form.data.ocrError, /connection lost/);
  assert.equal(form.data.ocrFields, null);
  assert.equal(requests[0].data.grade, 4);
  assert.equal(form.memory.has('ocr_recovery_photo-file'), true);
  const requestId = requests[0].data.requestId;
  online = true;
  form.recoverOcr();
  await settle();
  assert.equal(requests[1].action, 'task.get');
  assert.equal(requests[1].data.type, 'ocr');
  assert.equal(requests[1].data.requestId, requestId);
  assert.equal(form.data.ocrUncertain, false);
  assert.equal(form.memory.has('ocr_recovery_photo-file'), false);

  const unconfigured = page('form', { call: async () => {
    throw Object.assign(new Error('请配置图片模型'), { code: 'AI_NOT_CONFIGURED' });
  } });
  unconfigured.setData({ sourceFileId: 'other-file', photoAiMode: true, students: [{ grade: 3 }] });
  unconfigured.recognizeImage();
  await settle();
  assert.equal(unconfigured.data.ocrUncertain, false);
  assert.equal(unconfigured.data.ocrError, '请配置图片模型');
  assert.equal(unconfigured.memory.has('ocr_recovery_other-file'), false);
});

test('image form: a recovery resend reports terminal errors without trapping the image in pending state', async () => {
  const form = page('form', { async call(action) {
    if (action === 'task.get') throw Object.assign(new Error('任务不存在'), { code: 'NOT_FOUND' });
    throw Object.assign(new Error('请配置阿里 AppCode'), { code: 'OCR_NOT_CONFIGURED' });
  } });
  form.setData({ sourceFileId: 'photo-file', ocrUncertain: true });
  form.ocrRequest = { requestId: 'original-ocr-request', fileId: 'photo-file', subject: 'math', grade: 3 };
  form.memory.set('ocr_recovery_photo-file', form.ocrRequest);
  form.recoverOcr();
  await settle();
  assert.equal(form.data.ocrError, '请配置阿里 AppCode');
  assert.equal(form.data.ocrUncertain, false);
  assert.equal(form.data.ocrBusy, false);
  assert.equal(form.memory.has('ocr_recovery_photo-file'), false);
});

test('image form: repeated connection failures keep the same recoverable request and show the cause', async () => {
  const form = page('form', { async call() {
    throw Object.assign(new Error('无法连接电脑服务 http://127.0.0.1:8787'), { code: 'LOCAL_AI_UNREACHABLE' });
  } });
  form.setData({ sourceFileId: 'photo-file', ocrUncertain: true });
  form.ocrRequest = { requestId: 'original-ocr-request', fileId: 'photo-file' };
  form.memory.set('ocr_recovery_photo-file', form.ocrRequest);
  form.recoverOcr();
  await settle();
  assert.match(form.data.ocrError, /127\.0\.0\.1:8787/);
  assert.equal(form.data.ocrUncertain, true);
  assert.equal(form.data.ocrBusy, false);
  assert.equal(form.memory.get('ocr_recovery_photo-file').requestId, 'original-ocr-request');
});

test('image form: failed rendering retains attachment and permits reloading or removal', async () => {
  const savedPath = 'http://usr/question.png';
  const form = page('form', { call: async () => ({ url: savedPath }) });
  form.setData({ sourceFileId: 'file_first', imageUrl: savedPath, questionText: '1 + 2 =', ocrText: 'candidate' });
  form.onImageError(errorEvent('http://usr/older.png'));
  assert.equal(form.data.imageError, '');
  form.onImageError(errorEvent(savedPath));
  assert.equal(form.data.imageUrl, '');
  assert.equal(form.data.sourceFileId, 'file_first');
  assert.equal(form.data.questionText, '1 + 2 =');
  assert.ok(form.data.imageError);
  await form.retryImage();
  assert.equal(form.data.imageUrl, savedPath);
  assert.equal(form.data.imageError, '');
  form.onImageError(errorEvent(savedPath));
  form.removeImage();
  assert.equal(form.data.sourceFileId, '');
  assert.equal(form.data.imageError, '');
  assert.equal(form.data.questionText, '1 + 2 =');
});

test('image form: failed upload remains retryable after preview also fails', async () => {
  let attempts = 0;
  const selection = { path: 'http://usr/question.png', format: 'png', size: 100 };
  const form = page('form', { call: async () => ({ url: selection.path }) }, {
    choose: async () => selection,
    async upload(value) {
      assert.equal(value.path, selection.path);
      if (++attempts === 1) throw new Error('upload interrupted');
      return { _id: 'file_first' };
    }
  });
  form.choosePhoto({ currentTarget: { dataset: { source: 'album' } } });
  await settle();
  assert.equal(form.data.uploadPending, true);
  assert.equal(form.data.imageBusy, false);
  form.onImageError(errorEvent(selection.path));
  assert.equal(form.data.imageUrl, '');
  form.retryUpload();
  await settle();
  assert.equal(form.data.uploadPending, false);
  assert.equal(form.data.sourceFileId, 'file_first');
  assert.equal(form.data.imageUrl, selection.path);
});

test('image detail: rendering errors allow retry without losing question text', async () => {
  const savedPath = 'wxfile://usr/question.png';
  const detail = page('detail', { call: async () => ({ url: savedPath }) });
  detail.setData({ question: { sourceFileId: 'file_first', questionText: '1 + 2 =' } });
  await detail.loadImage('file_first');
  detail.onImageError(errorEvent('wxfile://usr/older.png'));
  assert.equal(detail.data.imageError, '');
  detail.onImageError(errorEvent(savedPath));
  assert.equal(detail.data.imageUrl, '');
  assert.ok(detail.data.imageError);
  assert.equal(detail.data.question.questionText, '1 + 2 =');
  detail.retryImage();
  await settle();
  assert.equal(detail.data.imageUrl, savedPath);
  assert.equal(detail.data.imageError, '');
});

test('image detail: an outdated access request cannot restore a removed image', async () => {
  let resolveAccess;
  const detail = page('detail', { call: () => new Promise((resolve) => { resolveAccess = resolve; }) });
  const pending = detail.loadImage('file_first');
  await detail.loadImage('');
  resolveAccess({ url: 'http://usr/older.png' });
  await pending;
  assert.equal(detail.data.imageUrl, '');
  assert.equal(detail.data.imageLoading, false);
});
