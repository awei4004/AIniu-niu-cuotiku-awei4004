const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { once } = require('events');
const { createVisionAdapter, input } = require('../local-server/vision-adapter');
const { createPhotoAdapter } = require('../local-server/photo-adapter');
const { createService } = require('../local-server/service');
const { createServer } = require('../local-server');
const { createBackend } = require('./helpers/api-harness');
const photo = require('../miniprogram/services/photo-domain');

const env = { AI_PROVIDER: 'openai-compatible', AI_BASE_URL: 'https://text.example.test/v1',
  AI_MODEL: 'text-model', AI_API_KEY: 'text-secret', VISION_MODEL: 'vision-model',
  VISION_BASE_URL: 'https://vision.example.test/v1', VISION_API_KEY: 'vision-secret' };
const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const image = { base64: bytes.toString('base64'), size: bytes.length, format: 'png' };
const payload = { requestId: 'photo-request-test', subject: 'chinese', grade: 3, image };
const recognized = { text: '23 × 14 =', fields: { subject: 'math', questionType: '计算题',
  chapter: '两位数乘两位数', knowledgePoints: '两位数乘法、乘法进位' } };
const response = (value) => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }] });
const code = (value) => (failure) => failure.code === value;

test('photo provider can switch to vision using existing AI config without invoking Aliyun', async () => {
  let outgoing;
  const adapter = createPhotoAdapter({ env: { ...env, OCR_PROVIDER: 'ai-vision',
    VISION_MODEL: '', VISION_BASE_URL: '', VISION_API_KEY: '' },
  sendOcr: () => assert.fail('vision mode must not invoke Aliyun'),
  sendVision: async (request) => {
    outgoing = JSON.parse(request.body);
    return response({ ...recognized, text: '5 + 8 =' });
  } });
  assert.equal(adapter.status().ready, true);
  assert.equal((await adapter.recognize(payload)).text, '5 + 8 =');
  assert.equal(outgoing.model, env.AI_MODEL);
  assert.equal(outgoing.messages[1].content[1].image_url.url, `data:image/png;base64,${image.base64}`);
  assert.match(outgoing.messages[0].content, /手写题干也要识别/);
  assert.match(outgoing.messages[0].content, /不据此猜测教材版本或上下册/);
});

test('vision adapter uses configured image model, sends only image and teaching hints, and validates classifications', async () => {
  let outgoing;
  const adapter = createVisionAdapter({ env, send: async (request) => { outgoing = request; return response(recognized); } });
  assert.equal(adapter.status().ready, true);
  const result = await adapter.recognize({ ...payload, studentName: 'private-name', ownerId: 'private-owner' });
  assert.equal(result.fields.subject, 'math');
  assert.equal(result.provider, 'openai-compatible');
  const body = JSON.parse(outgoing.body);
  assert.equal(body.model, 'vision-model');
  assert.equal(outgoing.url.href, 'https://vision.example.test/v1/chat/completions');
  assert.equal(outgoing.headers.Authorization, 'Bearer vision-secret');
  assert.equal(body.messages[1].content[1].image_url.url, `data:image/png;base64,${image.base64}`);
  for (const privateValue of ['private-name', 'private-owner', 'vision-secret', 'text-secret']) {
    assert.equal(outgoing.body.includes(privateValue), false);
    assert.equal(JSON.stringify(adapter.status()).includes(privateValue), false);
  }
  const inherited = createVisionAdapter({ env: { AI_PROVIDER: 'demo', AI_BASE_URL: env.AI_BASE_URL,
    AI_MODEL: 'multimodal-model', AI_API_KEY: 'server-only-key' } });
  assert.equal(inherited.status().ready, true);
  const unconfigured = createVisionAdapter({ env: {} });
  assert.equal(unconfigured.status().ready, false);
  await assert.rejects(unconfigured.recognize(payload), code('AI_NOT_CONFIGURED'));
});

test('photo boundary rejects invalid image sizes, MIME mismatches, base64, grades and invalid model output', async () => {
  for (const value of [{ ...payload, grade: 7 }, { ...payload, subject: 'english' },
    { ...payload, image: { ...image, size: 5 * 1024 * 1024 + 1 } },
    { ...payload, image: { ...image, format: 'jpg' } }, { ...payload, image: { ...image, size: image.size + 1 } },
    { ...payload, image: { ...image, base64: 'not valid base64' } },
    { ...payload, image: { ...image, base64: 'AAAA' } }]) {
    assert.throws(() => input(value));
  }
  for (const value of [{ text: '' }, { ...recognized, text: 'x'.repeat(5001) },
    { ...recognized, fields: { ...recognized.fields, subject: 'english' } },
    { ...recognized, fields: { ...recognized.fields, chapter: 123 } },
    { ...recognized, fields: { ...recognized.fields, questionType: 'invented' } }]) {
    const adapter = createVisionAdapter({ env, send: async () => response(value) });
    await assert.rejects(adapter.recognize(payload));
  }
  const clean = photo.result({ ...recognized, apiKey: 'secret', fields: { ...recognized.fields, name: 'private' } });
  assert.equal(JSON.stringify(clean).includes('secret'), false);
  assert.equal(JSON.stringify(clean).includes('private'), false);
});

async function fixture(t, { send, loseResponse = false } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wrong-question-photo-'));
  let calls = 0;
  const visionAdapter = createVisionAdapter({ env, send: async (value) => {
    calls += 1;
    return send ? send(value) : response(recognized);
  } });
  const adapter = { status: () => ({ ready: true, provider: 'demo' }) };
  const service = createService({ directory, adapter, visionAdapter });
  const server = createServer(service);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  const requests = [];
  let lost = false;
  const api = createBackend('local', { localAiBaseUrl: url,
    fileSystem: { readFile(options) {
      assert.equal(options.encoding, 'base64');
      assert.equal(options.filePath, 'wxfile://usr/photo.png');
      options.success({ data: image.base64 });
    } },
    request(options) {
      requests.push(options.data);
      fetch(options.url, { method: 'POST', headers: options.header, body: JSON.stringify(options.data) })
        .then(async (result) => {
          const data = await result.json();
          if (loseResponse && !lost && options.data.action === 'ocr.recognize') {
            lost = true;
            options.fail({ errMsg: 'lost response' });
          } else options.success({ statusCode: result.status, data });
        }).catch(options.fail);
    }
  });
  const student = await api.call('student.create', { name: '学生隐私姓名', grade: 3 });
  const file = await api.call('file.register', { requestId: 'photo-upload-test', format: image.format, size: image.size });
  await api.call('file.complete', { fileId: file._id, localPath: 'wxfile://usr/photo.png' });
  return { directory, visionAdapter, adapter, service, api, url, student, requests, calls: () => calls,
    request: { requestId: payload.requestId, fileId: file._id, subject: payload.subject, grade: 3 } };
}

test('photo import saves a real recognition task, classified question and original image without cloud', async (t) => {
  const f = await fixture(t);
  assert.equal((await f.api.call('ocr.config')).ready, true);
  const task = await f.api.call('ocr.recognize', f.request);
  assert.equal(task.status, 'completed');
  assert.equal(task.result.fields.knowledgePoints, recognized.fields.knowledgePoints);
  assert.equal((await f.api.call('ocr.recognize', f.request))._id, task._id);
  assert.equal(f.calls(), 1);
  const questionInput = { studentId: f.student._id, questionText: task.result.text, ...task.result.fields,
    sourceFileId: f.request.fileId, ocrTaskId: task._id, ocrReviewed: true };
  await assert.rejects(f.api.call('question.create', { ...questionInput, ocrReviewed: false }), code('VALIDATION_ERROR'));
  const question = await f.api.call('question.create', questionInput);
  assert.equal(question.knowledgePoints, recognized.fields.knowledgePoints);
  assert.equal(question.chapter, recognized.fields.chapter);
  assert.equal(question.subject, 'math');
  assert.equal(question.sourceFileId, f.request.fileId);
  const persisted = fs.readFileSync(path.join(f.directory, 'tasks.json'), 'utf8');
  assert.equal(persisted.includes(image.base64), false);
  assert.equal(persisted.includes('学生隐私姓名'), false);
  assert.equal(persisted.includes(env.VISION_API_KEY), false);
  assert.equal(JSON.stringify(f.requests).includes('学生隐私姓名'), false);
  await assert.rejects(f.api.call('ocr.recognize', { ...f.request, grade: 4 }), code('CONFLICT'));
  f.api.switchUser('other');
  await assert.rejects(f.api.call('task.get', { type: 'ocr', taskId: task._id }), code('NOT_FOUND'));
  await assert.rejects(f.api.call('ocr.recognize', f.request), code('NOT_FOUND'));
});

test('photo task recovery after lost response and service restart reuses the stored result', async (t) => {
  const f = await fixture(t, { loseResponse: true });
  await assert.rejects(f.api.call('ocr.recognize', f.request), code('LOCAL_AI_UNREACHABLE'));
  assert.equal(f.api.inspect('tasks')[0].status, 'running');
  const task = await f.api.call('task.get', { type: 'ocr', requestId: f.request.requestId });
  assert.equal(task.status, 'completed');
  assert.equal(task.result.fields.subject, 'math');
  const restarted = createService({ adapter: f.adapter, visionAdapter: f.visionAdapter, directory: f.directory });
  assert.equal((await restarted.call('ocr.recognize', payload)).status, 'completed');
  assert.equal(f.calls(), 1);
});

test('photo concurrent retries share one call and provider failures remain queryable', async (t) => {
  let release;
  let signal;
  const started = new Promise((resolve) => { signal = resolve; });
  const f = await fixture(t, { send: () => { signal(); return new Promise((resolve) => { release = resolve; }); } });
  const running = f.service.call('ocr.recognize', payload);
  await started;
  assert.equal((await f.service.call('ocr.recognize', payload)).status, 'running');
  assert.equal(f.calls(), 1);
  release(response({ text: '' }));
  const failed = await running;
  assert.equal(failed.errorCode, 'OCR_EMPTY');
  assert.equal((await f.service.call('ocr.recognize', payload)).status, 'failed');
  assert.equal(f.calls(), 1);
});

test('photo HTTP supports images beyond normal JSON limit while enforcing size and action routing', async (t) => {
  const f = await fixture(t);
  const larger = Buffer.alloc(150 * 1024);
  bytes.copy(larger);
  const call = (endpoint, action, data) => fetch(`${f.url}${endpoint}`, { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, data }) });
  const data = { ...payload, image: { format: 'png', size: larger.length, base64: larger.toString('base64') } };
  assert.equal((await call('/api', 'ocr.recognize', payload)).status, 400);
  assert.equal((await call('/api/photo', 'generation.config', {})).status, 400);
  assert.equal((await (await call('/api/photo', 'ocr.recognize', data)).json()).data.status, 'completed');
  const invalid = await call('/api/photo', 'ocr.recognize', { ...payload, image: { ...image, format: 'jpg' } });
  assert.equal((await invalid.json()).error.code, 'FILE_INVALID');
  const tooLarge = await fetch(`${f.url}/api/photo`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: ' '.repeat(7 * 1024 * 1024 + 1) });
  assert.equal(tooLarge.status, 413);
});
