const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { createAliyunOcrAdapter, createTransport, extractText, ENDPOINT } = require('../local-server/aliyun-ocr');
const { createPhotoAdapter } = require('../local-server/photo-adapter');
const { createService } = require('../local-server/service');
const { createBackend } = require('./helpers/api-harness');

const env = { OCR_PROVIDER: 'aliyun-market', ALIYUN_OCR_APPCODE: 'private-app-code', AI_PROVIDER: 'openai-compatible',
  AI_BASE_URL: 'https://text.example.test/v1', AI_MODEL: 'text-only-model', AI_API_KEY: 'private-ai-key' };
const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const image = { format: 'png', size: bytes.length, base64: bytes.toString('base64') };
const input = { requestId: 'aliyun-photo-request', image, subject: 'math', grade: 3 };
const words = { prism_wordsInfo: [{ word: '23 + 14 = ___' }, { word: '45 - 17 = ___' }] };
const fields = { subject: 'math', questionType: '计算题', chapter: '两位数加减法', knowledgePoints: '两位数加法、两位数减法' };
const code = (value) => (failure) => failure.code === value;

test('Aliyun OCR converts curl to JSON POST with server-only APPCODE and img without url', async () => {
  let outgoing;
  const adapter = createAliyunOcrAdapter({ env, send: async (request) => { outgoing = request; return words; } });
  assert.equal(adapter.status().ready, true);
  const result = await adapter.recognize(image);
  const body = JSON.parse(outgoing.body);
  assert.equal(outgoing.headers.Authorization, 'APPCODE private-app-code');
  assert.equal(outgoing.headers['Content-Type'], 'application/json; charset=UTF-8');
  assert.equal(outgoing.headers['Content-Length'], Buffer.byteLength(outgoing.body));
  assert.deepEqual(body, { img: image.base64, prob: false, charInfo: false, rotate: false, table: false, sortPage: false });
  assert.equal(Object.hasOwn(body, 'url'), false);
  assert.equal(result.text, '23 + 14 = ___\n45 - 17 = ___');
  assert.equal(result.provider, 'aliyun-market');
  assert.equal(JSON.stringify(adapter.status()).includes(env.ALIYUN_OCR_APPCODE), false);
  for (const config of [{}, { ALIYUN_OCR_APPCODE: 'bad\r\nheader' }, { ...env, ALIYUN_OCR_TIMEOUT_MS: 'bad' }]) {
    const invalid = createAliyunOcrAdapter({ env: config, send: () => assert.fail('must not send without config') });
    assert.equal(invalid.status().ready, false);
    await assert.rejects(invalid.recognize(image), code('OCR_NOT_CONFIGURED'));
  }
});

test('Aliyun OCR accepts documented text shapes and rejects empty, oversized or failed responses', () => {
  assert.equal(extractText(words), '23 + 14 = ___\n45 - 17 = ___');
  assert.equal(extractText({ content: '你好\n世界' }), '你好\n世界');
  assert.equal(extractText({ code: 200, data: words }), '23 + 14 = ___\n45 - 17 = ___');
  assert.equal(extractText({ code: '200', data: JSON.stringify(words) }), '23 + 14 = ___\n45 - 17 = ___');
  for (const value of [{ error_code: 400, content: 'must not use' }, { success: false, data: words },
    { code: 500, content: 'must not use' }, { prism_wordsInfo: [{}] }, { data: 'not-json' }, {}, null]) {
    assert.throws(() => extractText(value), code('PROVIDER_FAILED'));
  }
  assert.throws(() => extractText({ prism_wordsInfo: [] }), code('OCR_EMPTY'));
  assert.throws(() => extractText({ content: 'x'.repeat(5001) }), code('OCR_TOO_LONG'));
});

function transportMock(status, run) {
  let destroyed = false;
  const send = createTransport((url, options, callback) => {
    assert.equal(url, ENDPOINT);
    assert.equal(options.method, 'POST');
    assert.notEqual(options.rejectUnauthorized, false);
    const request = new EventEmitter();
    request.destroy = () => { destroyed = true; };
    request.end = () => {
      const response = new EventEmitter();
      response.statusCode = status;
      response.resume = () => {};
      setImmediate(() => run(response, callback));
    };
    return request;
  });
  return { send: () => send({ body: '{}', headers: {}, timeoutMs: 10 }), destroyed: () => destroyed };
}

test('Aliyun transport preserves TLS verification and sanitizes HTTP, timeout and broken responses', async () => {
  const success = transportMock(200, (response, callback) => {
    callback(response);
    response.emit('data', Buffer.from(JSON.stringify(words)));
    response.emit('end');
  });
  assert.deepEqual(await success.send(), words);
  for (const [status, expected] of [[401, 'OCR_AUTH_FAILED'], [403, 'OCR_AUTH_FAILED'], [429, 'OCR_RATE_LIMITED'],
    [400, 'FILE_INVALID'], [413, 'FILE_INVALID'], [422, 'FILE_INVALID'], [500, 'PROVIDER_FAILED']]) {
    const mock = transportMock(status, (response, callback) => callback(response));
    await assert.rejects(mock.send(), code(expected));
    assert.equal(mock.destroyed(), true);
  }
  for (const [run, expected] of [
    [(response, callback) => { callback(response); response.emit('aborted'); }, 'PROVIDER_FAILED'],
    [(response, callback) => { callback(response); response.emit('data', Buffer.alloc(2 * 1024 * 1024 + 1)); }, 'PROVIDER_FAILED'],
    [(response, callback) => { callback(response); response.emit('data', Buffer.from('bad')); response.emit('end'); }, 'PROVIDER_FAILED'],
    [() => {}, 'PROVIDER_TIMEOUT']
  ]) {
    const mock = transportMock(200, run);
    await assert.rejects(mock.send(), code(expected));
  }
});

test('Aliyun pipeline classifies OCR text using a text model and never sends the image or AppCode to AI', async () => {
  let aiRequest;
  const adapter = createPhotoAdapter({ env, sendOcr: async () => words, sendAi: async (request) => {
    aiRequest = request;
    return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ fields, text: 'must not replace OCR text' }) } }] };
  } });
  const result = await adapter.recognize(input);
  assert.equal(result.text, '23 + 14 = ___\n45 - 17 = ___');
  assert.deepEqual(result.fields, { ...fields, knowledgePointIds: ['MATH_ADD_TWO_DIGIT', 'MATH_SUB_TWO_DIGIT'],
    knowledgeReviewStatus: 'pending', knowledgeCatalogVersion: 1 });
  assert.equal(result.provider, 'aliyun-market');
  assert.equal(JSON.parse(aiRequest.body).model, 'text-only-model');
  assert.equal(aiRequest.body.includes('image_url'), false);
  assert.equal(aiRequest.body.includes(image.base64), false);
  assert.equal(aiRequest.body.includes(env.ALIYUN_OCR_APPCODE), false);
  assert.equal(aiRequest.body.includes(env.AI_API_KEY), false);
  assert.equal(JSON.stringify(adapter.status()).includes('private-'), false);
});

test('Aliyun OCR remains usable when classification is unconfigured, fails or returns malformed fields', async () => {
  for (const sendAi of [async () => { throw new Error('private-key'); },
    async () => ({ choices: [{ finish_reason: 'stop', message: { content: '{"fields":{}}' } }] }),
    async () => ({ choices: [{ finish_reason: 'stop', message: { content: '{"fields":null}' } }] })]) {
    const adapter = createPhotoAdapter({ env, sendOcr: async () => words, sendAi });
    const result = await adapter.recognize(input);
    assert.equal(result.text, '23 + 14 = ___\n45 - 17 = ___');
    assert.equal(result.fields, null);
    assert.ok(result.warning);
    assert.equal(JSON.stringify(result).includes('private-key'), false);
  }
  const noAi = createPhotoAdapter({ env: { ALIYUN_OCR_APPCODE: 'valid-code' }, sendOcr: async () => words,
    sendAi: () => assert.fail('must not use unconfigured AI') });
  assert.equal(noAi.status().ready, true);
  assert.equal(noAi.status().classificationReady, false);
  assert.equal((await noAi.recognize(input)).fields, null);
  const invalid = createPhotoAdapter({ env: { OCR_PROVIDER: 'invalid' } });
  assert.equal(invalid.status().ready, false);
  await assert.rejects(invalid.recognize(input), code('OCR_NOT_CONFIGURED'));
  assert.equal(createPhotoAdapter({ env: { ...env, OCR_PROVIDER: 'ai-vision' } }).status().provider, 'openai-compatible');
});

test('Aliyun results and failures integrate with local tasks, review and saving without duplicate OCR calls', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wrong-question-ali-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  let calls = 0;
  const photoAdapter = createPhotoAdapter({ env: { ALIYUN_OCR_APPCODE: 'valid-code' }, sendOcr: async () => { calls += 1; return words; } });
  const service = createService({ directory, adapter: { status: () => ({ ready: true }) }, visionAdapter: photoAdapter });
  const api = createBackend('local', { localAiBaseUrl: 'http://127.0.0.1:8787',
    fileSystem: { readFile: ({ success }) => success({ data: image.base64 }) },
    request: (options) => service.call(options.data.action, options.data.data)
      .then((data) => options.success({ statusCode: 200, data: { ok: true, data } }))
      .catch((failure) => options.success({ statusCode: 400, data: { ok: false, error: { code: failure.code, message: failure.message } } }))
  });
  const student = await api.call('student.create', { name: 'OCR学生', grade: 3 });
  const file = await api.call('file.register', { requestId: 'ali-image-upload', format: 'png', size: image.size });
  await api.call('file.complete', { fileId: file._id, localPath: 'wxfile://usr/photo.png' });
  const request = { requestId: input.requestId, fileId: file._id, grade: 3, subject: 'math' };
  const task = await api.call('ocr.recognize', request);
  assert.equal(task.status, 'completed');
  assert.equal(task.provider, 'aliyun-market');
  assert.equal(task.result.fields, null);
  assert.ok(task.result.warning);
  assert.equal((await api.call('ocr.recognize', request))._id, task._id);
  assert.equal(calls, 1);
  const question = await api.call('question.create', { studentId: student._id, subject: 'math', questionText: task.result.text,
    sourceFileId: file._id, ocrTaskId: task._id, ocrReviewed: true, knowledgePoints: '手动知识点' });
  assert.equal(question.knowledgePoints, '手动知识点');
  assert.equal(question.questionText, task.result.text);
  const persisted = fs.readFileSync(path.join(directory, 'tasks.json'), 'utf8');
  assert.equal(persisted.includes(image.base64), false);
  assert.equal(persisted.includes('valid-code'), false);

  const failedAdapter = createPhotoAdapter({ env, sendOcr: async () => { throw Object.assign(new Error('认证失败'), { code: 'OCR_AUTH_FAILED' }); } });
  const failedService = createService({ directory, adapter: {}, visionAdapter: failedAdapter });
  const failed = await failedService.call('ocr.recognize', { ...input, requestId: 'ali-failed-request' });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.errorCode, 'OCR_AUTH_FAILED');
  assert.equal((await failedService.call('task.get', { type: 'ocr', requestId: 'ali-failed-request' })).status, 'failed');
});
