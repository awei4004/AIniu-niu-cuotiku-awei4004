const https = require('https');
const rules = require('../miniprogram/services/image-domain');

const ENDPOINT = 'https://gjbsb.market.alicloudapi.com/ocrservice/advanced';

function httpFailure(status) {
  if (status === 401 || status === 403) return rules.error('OCR_AUTH_FAILED', '阿里 OCR 认证失败，请检查 AppCode、服务购买状态和调用权限');
  if (status === 429) return rules.error('OCR_RATE_LIMITED', '阿里 OCR 调用过于频繁或额度不足，请检查套餐后重试');
  if (status === 400 || status === 413 || status === 422) return rules.error('FILE_INVALID', '阿里 OCR 无法处理该图片，请确认尺寸、格式及清晰度');
  return rules.error('PROVIDER_FAILED', '阿里 OCR 服务暂时不可用，请稍后重试');
}

function createTransport(request = https.request) {
  return ({ body, headers, timeoutMs }) => new Promise((resolve, reject) => {
    let req;
    let timer;
    let settled = false;
    const finish = (failure, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (failure) reject(failure); else resolve(value);
    };
    const stop = (failure) => { finish(failure); if (req) req.destroy(); };
    try {
      req = request(ENDPOINT, { method: 'POST', headers }, (response) => {
        response.on('error', () => stop(httpFailure()));
        response.on('aborted', () => stop(httpFailure()));
        if (settled) { response.resume(); return; }
        if (response.statusCode !== 200) { response.resume(); stop(httpFailure(response.statusCode)); return; }
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          if (settled) return;
          size += chunk.length;
          if (size > 2 * 1024 * 1024) stop(rules.error('PROVIDER_FAILED', '阿里 OCR 返回内容过大，请裁剪图片后重试'));
          else chunks.push(chunk);
        });
        response.on('end', () => {
          if (settled) return;
          try { finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
          catch (ignored) { finish(rules.error('PROVIDER_FAILED', '阿里 OCR 返回的内容不是有效 JSON')); }
        });
      });
      req.on('error', () => finish(httpFailure()));
      timer = setTimeout(() => stop(rules.error('PROVIDER_TIMEOUT', '阿里 OCR 识别超时，请查询原任务后再重试')), timeoutMs);
      req.end(body);
    } catch (ignored) { stop(httpFailure()); }
  });
}

function extractText(payload) {
  function checked(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || value.success === false
      || value.error_code !== undefined && ![0, '0'].includes(value.error_code)
      || value.code !== undefined && ![0, '0', 200, '200'].includes(value.code)) {
      throw rules.error('PROVIDER_FAILED', '阿里 OCR 返回识别失败，请检查套餐或更换照片');
    }
    return value;
  }
  const root = checked(payload);
  let result = root.data === undefined ? root : root.data;
  if (typeof result === 'string') {
    try { result = JSON.parse(result); }
    catch (ignored) { throw rules.error('PROVIDER_FAILED', '阿里 OCR 返回结果格式不正确'); }
  }
  result = checked(result);
  let text;
  if (Array.isArray(result.prism_wordsInfo)) {
    if (result.prism_wordsInfo.some((line) => !line || typeof line.word !== 'string')) {
      throw rules.error('PROVIDER_FAILED', '阿里 OCR 返回的文字行格式不正确');
    }
    text = result.prism_wordsInfo.map((line) => line.word).join('\n');
  } else if (typeof result.content === 'string') text = result.content;
  else throw rules.error('PROVIDER_FAILED', '阿里 OCR 返回结果缺少 content 或 prism_wordsInfo，请核对所购接口');
  if (!text.trim()) throw rules.error('OCR_EMPTY', '阿里 OCR 未识别到文字，请换一张清晰照片或调整图片方向');
  if (text.length > rules.MAX_TEXT) throw rules.error('OCR_TOO_LONG', '识别文字超过 5000 字，请裁剪到单道题后重试');
  return text.trim();
}

function createAliyunOcrAdapter({ env = process.env, send = createTransport() } = {}) {
  const timeoutMs = Number(env.ALIYUN_OCR_TIMEOUT_MS || 20000);
  const appCode = env.ALIYUN_OCR_APPCODE;
  const ready = typeof appCode === 'string' && /^[A-Za-z0-9_-]+$/.test(appCode)
    && Number.isInteger(timeoutMs) && timeoutMs >= 1000 && timeoutMs <= 60000;
  return {
    status: () => ({ provider: 'aliyun-market', ready }),
    async recognize(image) {
      if (!ready) throw rules.error('OCR_NOT_CONFIGURED', '请在电脑端配置 ALIYUN_OCR_APPCODE，保存后重启服务');
      // Send img only. The API requires img and url to be mutually exclusive.
      const body = JSON.stringify({ img: image.base64, prob: false, charInfo: false,
        rotate: env.ALIYUN_OCR_ROTATE === true || env.ALIYUN_OCR_ROTATE === 'true', table: false, sortPage: false });
      const payload = await send({ body, timeoutMs, headers: {
        Authorization: `APPCODE ${appCode}`, 'Content-Type': 'application/json; charset=UTF-8',
        'Content-Length': Buffer.byteLength(body)
      } });
      return { text: extractText(payload), provider: 'aliyun-market' };
    }
  };
}

module.exports = { createAliyunOcrAdapter, createTransport, extractText, ENDPOINT };
