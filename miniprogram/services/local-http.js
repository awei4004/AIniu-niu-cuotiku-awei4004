const { error } = require('./image-domain');

function request(baseUrl, action, data = {}) {
  return new Promise((resolve, reject) => {
    const endpoint = action === 'ocr.recognize' ? '/api/photo' : '/api';
    wx.request({ url: `${baseUrl.replace(/\/$/, '')}${endpoint}`, method: 'POST', data: { action, data },
      header: { 'content-type': 'application/json' }, timeout: 75000,
      success(response) {
        const body = response.data;
        if (body && body.ok === false && body.error) reject(error(body.error.code, body.error.message));
        else if (response.statusCode === 200 && body && body.ok === true && body.data) resolve(body.data);
        else reject(error('LOCAL_AI_UNREACHABLE', '本地 AI 服务响应异常，请检查电脑端服务'));
      },
      fail(failure) {
        const timedOut = /timeout/i.test(failure && failure.errMsg || '');
        reject(error(timedOut ? 'LOCAL_AI_TIMEOUT' : 'LOCAL_AI_UNREACHABLE', timedOut
          ? '本地服务响应超时，识别任务可能仍在执行'
          : `无法连接电脑服务 ${baseUrl}，请在项目目录运行 npm.cmd run dev:ai，并保持终端运行；开发者工具需开启不校验合法域名`));
      }
    });
  });
}

module.exports = { request };
