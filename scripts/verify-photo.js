const fs = require('fs');
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const { createPhotoAdapter } = require('../local-server/photo-adapter');

async function main() {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../local-server/config.local.json'), 'utf8'));
  const env = { ...config, ...process.env };
  const canvas = createCanvas(800, 260);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, 800, 260);
  context.fillStyle = '#000000';
  context.font = '72px sans-serif';
  context.fillText('23 + 14 = ___', 70, 155);
  const bytes = canvas.toBuffer('image/png');
  const adapter = createPhotoAdapter({ env });
  if (!adapter.status().ready) throw Object.assign(new Error('请先配置 OCR_PROVIDER 和 ALIYUN_OCR_APPCODE；AI 识图模式需配置图片模型'), { code: 'OCR_NOT_CONFIGURED' });
  const result = await adapter.recognize({ subject: 'math', grade: 3,
    image: { format: 'png', size: bytes.length, base64: bytes.toString('base64') } });
  if (!/23\s*\+\s*14/.test(result.text)) throw Object.assign(new Error('返回文字与测试算式不符'), { code: 'OCR_VERIFY_FAILED' });
  console.log(`文字识别服务：${result.provider}；分类${result.fields ? '已完成' : '未完成，可手动补充'}。`);
  console.log('图片识别真实联通通过；实际错题和分类准确性仍需人工验收。');
}

main().catch((failure) => {
  console.error(`${failure.code || 'PHOTO_VERIFY_FAILED'}：${failure.code ? failure.message : '图片识别测试失败'}`);
  process.exitCode = 1;
});
