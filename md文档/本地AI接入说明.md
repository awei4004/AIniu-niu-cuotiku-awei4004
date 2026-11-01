# 本地 AI 接入与 Git 分支

## 当前实现

分支为 `codex/local-ai`，从已有真实 AI 云端接入的 `main` 分出。该版本不需要开通微信云开发，先在微信开发者工具的模拟器里使用。

```text
微信开发者工具中的小程序
  → wx.request → 电脑 http://127.0.0.1:8787/api
  → HTTPS → 配置的 AI 服务商
  → 候选题保存到小程序本地 → 人工确认 → 练习 / PDF
```

学生、错题、候选题和练习记录继续存在小程序缓存中；电脑服务负责 AI 出题、照片文字识别、知识点分类和任务恢复。清理小程序缓存会丢失本地业务数据，电脑端任务文件不能代替错题库备份。

## 1. 填写电脑端配置

打开 `local-server/config.local.json`，填写：

```json
{
  "OCR_PROVIDER": "aliyun-market",
  "ALIYUN_OCR_APPCODE": "购买该OCR接口后获得的AppCode",
  "ALIYUN_OCR_TIMEOUT_MS": "20000",
  "ALIYUN_OCR_ROTATE": false,
  "AI_PROVIDER": "openai-compatible",
  "AI_BASE_URL": "https://你的服务商基础地址/v1",
  "AI_MODEL": "服务商实际模型ID",
  "AI_API_KEY": "你的密钥",
  "AI_TIMEOUT_MS": "45000",
  "AI_MAX_TOKENS": "4096",
  "AI_TOKEN_PARAMETER": "max_tokens",
  "AI_RESPONSE_FORMAT": "json_object",
  "LOCAL_AI_PORT": "8787"
}
```

基础地址由服务商提供，不要重复附加 `/chat/completions`。接口需要兼容非流式 Chat Completions。模型要求 `max_completion_tokens` 时修改 `AI_TOKEN_PARAMETER`；不支持 JSON 响应格式参数时，把 `AI_RESPONSE_FORMAT` 改成 `text`。

配置文件已被 `.gitignore` 排除。新克隆项目首次启动会从 `config.example.json` 自动创建空配置。程序先读取配置文件，再使用同名进程环境变量覆盖配置；修改后需要重启服务。

仅配置齐全不会请求 AI，也不代表认证已通过。`AI_PROVIDER=demo` 可明确启用电脑端演示测试，此时页面显示“演示出题”。

### 照片识别与知识点分类

当前默认使用你提供的阿里云市场接口 `https://gjbsb.market.alicloudapi.com/ocrservice/advanced`。在 `local-server/config.local.json` 中配置 `OCR_PROVIDER=aliyun-market` 和 `ALIYUN_OCR_APPCODE`。这里只填 AppCode 的原值，不加 `APPCODE ` 前缀；请求头由服务端生成。该凭据不是出题 AI 的 API Key，不要写到小程序代码里。

调用链是：照片 → 阿里 OCR 文字识别 → 已配置的文字 AI 分类 → 表单校对。阿里 OCR 只负责转文字，知识点分类使用原来的 `AI_MODEL`，不要求这个 AI 模型支持图片。分类未配置或调用失败时，仍返回已识别文字，并显示手动补充分类的提示。

请求代码位于 `local-server/aliyun-ocr.js`，使用 Node.js 原生 `https.request`，发送 JSON：`img` 为图片的 Base64，不同时发送 `url`。默认参数与提供的 curl 一致，`ALIYUN_OCR_ROTATE=true` 可开启自动旋转。默认 OCR 超时 20 秒，可通过 `ALIYUN_OCR_TIMEOUT_MS` 调整（1000 至 60000 毫秒）。HTTPS 保持正常证书校验，不复制 curl 的 `-k` 行为。服务兼容直接返回的 `content`、`prism_wordsInfo[].word`，以及外层 `data` 包装；实际账户和接口响应仍需配置 AppCode 后验证。

如果要切回之前的多模态 AI 图片识别，明确设置 `OCR_PROVIDER=ai-vision`。该模式需要能接收 Chat Completions `image_url` 数据的模型，默认复用 `AI_BASE_URL`、`AI_MODEL`、`AI_API_KEY`；可用以下配置单独指定图片模型：

```json
"VISION_MODEL": "支持图片输入的模型ID",
"VISION_BASE_URL": "https://图片服务商基础地址/v1",
"VISION_API_KEY": "图片服务密钥"
```

这些字段仅用于 `ai-vision` 模式，放在现有 JSON 对象内。留空或不填的项目继承对应 AI 配置；也支持 `VISION_TIMEOUT_MS`、`VISION_MAX_TOKENS`、`VISION_TOKEN_PARAMETER`、`VISION_RESPONSE_FORMAT`。配置齐全只代表格式有效，是否支持图片、模型权限和识别效果需实际验证。

在错题录入页操作：

1. 选择学生，点击“拍照”或“从相册选择”，使用单道题的 JPG/PNG 图片（最多 5 MB）。开发者工具内可先从相册选择本机照片；拍照能力取决于当前运行设备。
2. 点击“识别题目与分类”，确认将原图发送至配置的识别服务。阿里模式下只把 OCR 文字发送给分类 AI，电脑本地服务并非离线识别。
3. 校对题目文字、识别学科、题型、章节和知识点。分类建议可以修改；无法确定的章节或知识点可能为空，不会编造教材单元号。
4. 点击“确认并填入题目与分类”，再补充答案、错误原因、解析并保存。图片识别不自动求解，也不覆盖这些答案字段。已有题目或分类需要替换时会先询问。
5. 请求中断后点击“查询识别任务”，复用原任务。服务重启后未完成任务会标为中断，查看结果后再决定是否重新识别。

识别结果的知识点使用现有 `knowledgePoints` 字段保存，章节使用 `chapter` 字段；在错题列表的关键字搜索中可检索知识点。当前不新增固定教材分类树，也不支持整张试卷自动拆成多题；请先裁剪到一道题。

原图只在小程序本地持久目录中保留，调用时发送给识别服务；电脑端 `tasks.json` 保存识别文字和分类结果，不保存原图 Base64 或 AppCode。图片本身可能含个人信息，建议识别前裁掉姓名、学校等区域。

运行 `npm.cmd run verify:photo` 可用程序生成的简单算式图片测试当前识别服务。该命令会真实调用 OCR（以及已配置的分类 AI），可能消耗服务额度；缺少 AppCode 时会直接提示未配置，不会发起请求。

### 手写题目使用视觉 AI

如果阿里 OCR 对手写算式返回空白或不完整文字，可在 `local-server/config.local.json` 中设置：

```json
"OCR_PROVIDER": "ai-vision"
```

保存后重启本地服务即可，小程序无需切换按钮。此模式将原图发送给配置的 AI 服务，直接返回题目和知识点分类，不调用阿里 OCR。接口必须支持图片输入。

默认复用 `AI_BASE_URL`、`AI_MODEL`、`AI_API_KEY`。需要单独的视觉模型时，可填写 `VISION_BASE_URL`、`VISION_MODEL`、`VISION_API_KEY` 覆盖对应配置；密钥只放在电脑端，不能放入小程序或提交 Git。切回阿里 OCR 时将 `OCR_PROVIDER` 改为 `aliyun-market` 并重启。

已用实际侧拍手写照片验证：阿里 OCR 开关自动旋转均返回空结果，手动转正仍未完整识别；当前配置的视觉 AI 可从原图识别出 `5 + 8 =`。这只代表该样本验证通过，不保证所有照片或分类准确。识别结果需校对后再填入，不能将单个字符误认为完整题目。

## 2. 启动本地服务

在项目根目录终端运行：

```powershell
npm.cmd install
npm.cmd run dev:ai
```

本项目需要 Node.js 18 或以上版本。首次克隆需要安装已有依赖；已有 `node_modules` 时直接启动即可，本次没有新增第三方依赖。

默认监听 `127.0.0.1:8787`。服务启动后可在浏览器打开 `http://127.0.0.1:8787/health`，应返回 `ok: true`；其中 `ready: false` 表示 AI 配置未完成。健康检查不会调用供应商。

若端口占用，在电脑配置中修改 `LOCAL_AI_PORT`，并同步修改小程序 `localAiBaseUrl` 中的端口。

## 3. 设置小程序

`miniprogram/config/env.js` 已设置为：

```js
module.exports = {
  cloudEnvId: '',
  localAiBaseUrl: 'http://127.0.0.1:8787'
};
```

两个配置都为空时使用原本的本地演示出题；填写云环境时云模式优先。本地 AI 模式不要求云环境 ID。

在微信开发者工具右上角“详情”的“本地设置”中，启用“不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书”这一调试选项，然后重新编译。不同工具版本文案可能略有差异。

本版服务只监听电脑回环地址，不支持直接用手机扫码访问，也不作为公网发布方案。手机上的 `127.0.0.1` 指向手机自身。

## 4. 验收

1. 打开原有或新建的错题，进入“生成同类题”。
2. 服务未启动时显示“AI 未连接”，已有候选题仍可查看；启动后点击“重试”。
3. 配置为空时显示“AI 待配置”。配置后重启服务、点击“重试”，显示“AI 出题”。
4. 先生成 1 道数学题，再检查题目、答案和解析，确认后练习并导出 PDF。
5. 请求中断时使用“查询原任务”。电脑保存任务结果，同一请求编号复用结果，避免重复调用。
6. 另选一张清晰的数学或语文错题照片，测试识别、分类校对、应用、保存以及重新打开。知识点分类以人工校对为准。

任务文件位于 `local-server/data/tasks.json`，已被 Git 忽略，包含生成内容。不要在任务未确认时删除它。服务重启会把未完成任务标为中断，不自动再次调用服务商；原请求可能已经计费，请确认后再生成。

AI 接口错误、输出结构和重复题会校验；答案正确性与教学质量仍需人工验收。当前自动化测试使用模拟 AI 返回值和真实本机 HTTP，不代表真实供应商联通已验收。

## Git 使用

当前已经创建并切换到 `codex/local-ai`。创建分支时，已有的未提交 AppID 修改一并保留，没有自动提交。

检查分支及修改：

```powershell
git branch --show-current
git status
git diff
```

确认修改后提交，再切回主线：

```powershell
git add .
git commit -m "feat: add local AI generation server"
git switch main
```

未提交的修改可能跟随分支切换。提交后再切换，才能把这版开发记录固定在该分支中。`config.local.json`、电脑任务数据和日志默认不会加入提交。AppID 属于项目配置，是否一并提交由你决定。

以后继续本地版本：

```powershell
git switch codex/local-ai
npm.cmd run dev:ai
```

若后续希望把这版并回主线，在确认提交和验收后执行：

```powershell
git switch main
git merge codex/local-ai
```
