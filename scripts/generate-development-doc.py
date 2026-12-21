from docx import Document
from docx.shared import Cm, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / '小学生语文数学错题知识库_开发文档.docx'
d = Document()
sec = d.sections[0]
sec.top_margin = Cm(2.54); sec.bottom_margin = Cm(2.54); sec.left_margin = Cm(2.54); sec.right_margin = Cm(2.54)

def font(run, name='宋体', size=12, bold=None):
    run.font.name = name; run._element.rPr.rFonts.set(qn('w:eastAsia'), name); run.font.size = Pt(size)
    if bold is not None: run.bold = bold

normal = d.styles['Normal']; normal.font.name='宋体'; normal.font.size=Pt(12); normal._element.rPr.rFonts.set(qn('w:eastAsia'),'宋体')
normal.paragraph_format.line_spacing=1.5; normal.paragraph_format.first_line_indent=Pt(24); normal.paragraph_format.space_after=Pt(6)
for style_name, size in [('Heading 1',14),('Heading 2',12),('Heading 3',12)]:
    s=d.styles[style_name]; s.font.name='黑体' if style_name!='Heading 3' else '宋体'; s._element.rPr.rFonts.set(qn('w:eastAsia'),s.font.name); s.font.size=Pt(size); s.font.bold=True
    s.paragraph_format.first_line_indent=Pt(0); s.paragraph_format.keep_with_next=True
    s.paragraph_format.space_before=Pt(12); s.paragraph_format.space_after=Pt(6)

def p(text='', style=None, center=False, noindent=False, bold=False):
    x=d.add_paragraph(style=style)
    if center: x.alignment=WD_ALIGN_PARAGRAPH.CENTER
    if noindent: x.paragraph_format.first_line_indent=Pt(0)
    r=x.add_run(text); font(r,bold=bold)
    return x
def h1(t): d.add_heading(t,1)
def h2(t): d.add_heading(t,2)
def h3(t): d.add_heading(t,3)
def table(headers, rows, widths=None):
    t=d.add_table(rows=1, cols=len(headers)); t.style='Table Grid'; t.alignment=WD_TABLE_ALIGNMENT.CENTER
    for i,val in enumerate(headers):
        c=t.rows[0].cells[i]; c.text=str(val); c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
        sh=OxmlElement('w:shd'); sh.set(qn('w:fill'),'DCE6F1'); c._tc.get_or_add_tcPr().append(sh)
        for r in c.paragraphs[0].runs: font(r,'黑体',10,True)
    for row in rows:
        cells=t.add_row().cells
        for i,val in enumerate(row):
            cells[i].text=str(val); cells[i].vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP
            for pp in cells[i].paragraphs:
                pp.paragraph_format.first_line_indent=Pt(0); pp.paragraph_format.line_spacing=1.15; pp.paragraph_format.space_after=Pt(2)
                for rr in pp.runs: font(rr,'宋体',10)
    if widths:
        for row in t.rows:
            for i,w in enumerate(widths): row.cells[i].width=Cm(w)
    d.add_paragraph().paragraph_format.space_after=Pt(1)
def code(s):
    x=p(s,noindent=True); x.paragraph_format.left_indent=Cm(.5); x.paragraph_format.right_indent=Cm(.5)
    for r in x.runs: font(r,'Consolas',9)

# Cover and contents
x=d.add_paragraph(); x.alignment=WD_ALIGN_PARAGRAPH.CENTER; x.paragraph_format.space_before=Pt(100); x.paragraph_format.first_line_indent=Pt(0)
r=x.add_run('小学生语文数学错题知识库微信小程序\n开发文档'); font(r,'黑体',22,True)
for s in ['课程项目说明书','项目名称：小学生语文数学错题知识库','开发平台：微信小程序、Node.js 本地服务、微信云开发（可选）','课程名称：____________________________','学院/班级：____________________________','学生姓名：______________  学号：______________','指导教师：____________________________','文档日期：2026年12月9日']:
    p(s,center=True,noindent=True)
d.add_page_break(); h1('目录')
for s in ['一、引言','二、系统需求分析','三、总体设计','四、详细设计','五、数据库设计','六、关键功能实现','七、系统测试','八、总结与心得','九、参考文献','十、附录']: p(s,noindent=True)
p('注：目录按章节编排。最终页码可在 Word 中通过“引用→目录”生成或更新。',noindent=True)
d.add_page_break()

h1('一、引言')
h2('（一）项目背景')
p('小学阶段的语文和数学学习以持续练习、及时纠错和重复巩固为主。家庭作业本、单元试卷和练习册上的错题通常分散在不同纸张中，家长往往需要手工抄题、拍照保存或临时整理。随着时间推移，题目来源、学生当时的答案、错误原因与后续掌握情况容易脱节，复习时难以快速找到真正需要再练的内容。错题整理因此不只是“把题目存下来”，还涉及学生维度的归档、知识点检索、针对性练习、结果记录和资料输出。')
p('本项目面向上述学习管理场景，建设原生微信小程序“错题知识库”。系统把手动录题、图片识别、知识点归类、同类题生成、在线练习、复习记录以及 PDF 导出组织成一个可连续使用的流程。项目当前代码包含本地演示链路和云开发链路：默认配置使用微信端本地存储，并可连接电脑上的 Node.js AI 服务；配置云环境后，业务数据可由云函数及云数据库处理。真实 AI、OCR 服务需要各自的供应商参数，演示结果与真实供应商结果在页面和服务逻辑中作区分。')
h2('（二）要解决的问题')
p('第一，解决错题分散、难以检索的问题。按学生、学科、掌握状态和知识点组织记录，并支持关键词搜索，减少家长翻找纸质材料的时间。第二，降低录入成本。除手工填写外，支持拍照或相册选图、保存原图、OCR 识别和人工校对；识别结果先作为候选文本，用户确认后才写入题目，降低公式、手写体和低清图片造成的错误。第三，把错题转化为练习。系统依据错题生成候选同类题，但要求家长确认后才能进入练习，防止未经审核的答案直接影响学生。第四，保留学习过程。提交答案后记录题目快照和判定状态，使题目日后被修改时历史仍可解释。第五，便于线下复习。家长可选择错题生成 A4 练习版或解析版 PDF，适用于屏幕预览和打印。')
h2('（三）目标用户与使用环境')
p('第一版主要服务家长。家长是账号持有人，能够创建和切换多个学生档案，整理孩子的错题、检查生成练习并对开放式答案进行人工判定。学生在当前版本中是家长管理的档案对象，不要求独立注册。班主任是潜在扩展用户，但班级、教师账号、家校协作权限尚未纳入当前 MVP。使用环境以微信小程序为主，开发和演示可运行于微信开发者工具；需要真实识别或模型生成时，可分别配置本地服务或云函数环境。')

h1('二、系统需求分析')
h2('（一）用户故事')
table(['编号','用户故事','验收价值'],[
['US-01','作为家长，我要为孩子建立年级档案，以便将不同孩子的题目分开管理。','错题、练习和记录均绑定学生。'],['US-02','作为家长，我要手动录入或拍照识别错题，并能校对识别文本。','识别错误可在保存前修正。'],['US-03','作为家长，我要按学科、知识点、状态检索错题。','复习入口能快速收窄题目范围。'],['US-04','作为家长，我要从错题生成同类题、编辑并确认。','练习题经人工审核后再发布。'],['US-05','作为学生，我要在线作答并查看结果或解析。','客观题自动判定，开放题可待家长判定。'],['US-06','作为家长，我要查看历史并导出打印资料。','历史快照稳定，支持练习版及解析版。']], [2.0,8.0,7.0])
h2('（二）MVP 范围')
p('本项目的最小可用版本覆盖单个家庭的错题管理闭环：用户初始化、一个用户维护多个学生、手动建档、错题新增/查询/修改/软删除、图片上传与 OCR 候选结果校对、知识点选择、同类题生成及候选审核、在线练习、复习记录、PDF 导出。首要验收路径是“新增学生—保存错题—按知识点复习—生成并确认练习—提交答案—查看记录—导出资料”。本地模式用于免云端账号的课堂演示；云函数、云存储、真实 AI 和真实 OCR 属于部署选项，需配置凭证和完成联通验收。')
p('当前明确不纳入 MVP 的内容包括教师班级管理、学生独立登录、班级统计、自动推送复习计划、复杂几何/手写公式的可靠识别、作文自动评分和 Word 导出。有限范围的演示出题有明确提示，不代表能够覆盖小学所有题型。')
h2('（三）功能清单')
table(['编号','功能','说明'],[
['F-01','用户初始化','云端依据微信 OPENID 建立用户；本地模式使用本地用户上下文。'],['F-02','学生管理','新增、修改、切换学生；关联数据存在时阻止删除以保护历史。'],['F-03','错题管理','录入语数题目、答案、解析、错误原因、知识点和掌握状态；查询及编辑。'],['F-04','图片采集与 OCR','相机/相册选图，校验 JPG/PNG 和 5 MB 上限，持久化原图并创建识别任务。'],['F-05','知识点分类','按统一目录选择知识点，支持人工确认与筛选。'],['F-06','同类题生成','设置数量与难度，调用本地/云端 AI 或明确标记的演示模板。'],['F-07','候选题审核','候选题可编辑、删除、确认；题源变化时旧题不能确认。'],['F-08','在线练习','已确认题可作答；答案解析在提交后返回，开放题待成人判定。'],['F-09','复习记录','保存提交结果、时间、题目快照并可回看。'],['F-10','PDF 导出','选择 1 至 20 道同一学生错题，生成 A4 练习版/解析版 PDF。']], [1.5,3.0,12.5])
h2('（四）质量需求与约束')
p('安全方面，服务端以当前用户身份校验学生、错题、图片、生成题和记录归属，模型密钥不写入小程序前端。可靠性方面，生成、OCR 和导出有任务状态及请求编号；重复提交尽量复用已有任务，失败可查明并重试。数据一致性方面，生成题保留题源版本，练习记录保存快照，关键的批次写入与提交使用事务。易用性方面，OCR 结果可编辑、失败仍能手动录题、等待中保留重试入口。性能方面，云端列表分批读取，图片大小和 PDF 页数均有限制。适用性约束是微信基础库、云环境权限、供应商服务可用性和用户凭证配置；自动测试不能替代真机与真实服务验证。')

h1('三、总体设计')
h2('（一）系统架构')
x=p('微信小程序页面层\n错题库 / 录入详情 / 生成 / 练习 / 复习 / 导出 / 学生管理\n↓ services/api.js 与领域服务\n本地模式：微信缓存 + 本地图片 + localhost:8787 AI 服务\n云端模式：云函数 api → 云数据库 / 云存储 → AI、OCR、PDF 适配器\n↓ 外部服务：兼容 Chat Completions、腾讯云 OCR（云端）、可配置本地 OCR/AI、PDF 渲染',noindent=True,center=True)
x.paragraph_format.left_indent=Cm(1); x.paragraph_format.right_indent=Cm(1)
p('图 1  系统逻辑架构图（依据当前仓库模块归纳）',noindent=True,center=True)
p('前端采用微信小程序原生页面和 WXML/WXSS，页面注册与导航遵循小程序框架的页面配置方式[1]。页面层负责表单、筛选、导航和状态反馈；services 层封装接口调用、领域校验、图片流程及 PDF 客户端行为；utils/storage.js 为本地模式提供持久化。云端入口 cloudfunctions/api/index.js 负责鉴权上下文、用户初始化和 action 分发，图片、生成、导出能力再委托服务模块；云端数据能力采用云函数和云数据库的服务端访问模式[2]。AI 与 OCR 适配器隔离供应商协议，方便替换供应商并把密钥限制在服务端配置。')
h2('（二）模块划分')
table(['模块','主要实现位置','职责'],[
['小程序外壳','miniprogram/app.js、app.json、app.wxss','注册页面路由、全局样式、tabBar。'],['错题与学生','pages/questions、pages/students、services/api.js','表单、列表、详情、归属及生命周期操作。'],['生成与复习','pages/generation、pages/practice、pages/review；practice-domain.js','题目校验、版本绑定、判题、快照和历史。'],['图片与分类','image-client.js、image-domain.js、knowledge-domain.js','图片校验、上传、OCR 任务、知识点标准化。'],['PDF 导出','pages/export、export-client.js、pdf-local.js、云端 export-service.js','选择错题、任务恢复、布局与 PDF 生成。'],['本地 AI 服务','local-server/','接收本地 AI/OCR 请求、调用适配器并返回规范化结果。'],['云端 API','cloudfunctions/api/','鉴权、业务分发、云数据库读写、云存储和服务端适配。'],['自动检查','tests/、scripts/check.js','领域/API/页面模拟测试及模板编译检查。']], [3.0,6.0,8.0])
h2('（三）技术选型及理由')
p('客户端选用微信原生小程序技术栈，原因是核心任务是微信内使用相机、文件、页面导航和文档打开能力，原生 API 可减少跨端桥接[1]。服务端采用 Node.js CommonJS 模块，与现有领域代码一致，也便于本地 AI 服务和微信云函数复用 JavaScript 规则。数据访问通过统一的 api 服务封装，让页面不直接依赖本地缓存或云数据库实现。云模式使用微信云函数和数据库，避免将供应商密钥放入客户端，并利用当前用户上下文做归属校验[2]。PDF 采用 pdf-lib[4]；云端嵌入 Noto Sans SC 字体生成可选中文本，本地受运行环境限制使用 Canvas 绘制页面图像后封装。OCR 与文本模型通过适配器隔离，部署配置缺失时明确失败或回退到标记的演示流程，而不伪称真实识别。')
h2('（四）开发进度')
table(['阶段','主要交付','当前实现'],[['阶段一','用户和学生基础数据','本地/云端学生管理及用户隔离。'],['阶段二','错题 CRUD 和筛选','手动录题、详情、掌握状态、软删除。'],['阶段三','同类题与练习闭环','生成、审核、练习、判题和历史快照。'],['阶段四','图片录题及 OCR','原图持久化、任务恢复、校对、知识点分类。'],['阶段五','资料导出','A4 练习版/解析版、任务恢复及 PDF 校验。']], [2.5,5.0,9.5])
p('项目按阶段逐步扩展，阶段间共享数据模型和领域规则。仓库文档给出了各阶段的手工验收步骤；本次生成文档时，自动化测试已实际执行通过，但微信开发者工具真机视觉验收、真实 OCR/模型账号联通和云数据库部署仍应单独记录日期、环境与结果。')

h1('四、详细设计')
h2('（一）页面结构与导航')
p('app.json 注册九个页面。底部 tabBar 为“错题库”“复习”“我的”；错题库页面进入录入表单、详情和导出页，详情可跳转同类题生成；复习页关联待确认题、在线练习、答题结果和记录；我的页面承载学生管理及个人入口。表单页面负责题目、学科、学生、年级、答案、错误原因、知识点与掌握状态。图片录入作为表单内流程，避免识别文本和最终题目脱离。')
table(['页面','主要交互','关键校验'],[['错题库 pages/questions/index','学生切换、搜索、学科/知识点/状态筛选、进入详情或导出。','列表只展示未软删除且归属当前用户的数据。'],['录入 pages/questions/form','手动填写、选图、上传、识别、校对后保存。','题目必填；图片和识别任务必须匹配并完成校对。'],['详情 pages/questions/detail','查看原图、题目、答案，编辑、删除、发起生成。','版本冲突提示重新加载；图片访问校验归属。'],['生成 pages/generation/index','配置数量难度、查看候选题、编辑并确认。','候选结构、数量、答案和题源版本均验证。'],['练习 pages/practice/index','输入答案、提交、展示结果和解析。','提交编号幂等；未确认题禁止练习。'],['复习 pages/review/index','待确认、练习入口、记录和历史详情。','答案在提交前隐藏，历史读取快照。'],['导出 pages/export/index','筛选错题、选择模板、查看任务、打开 PDF。','同一学生 1–20 题，任务失败可恢复重试。'],['学生 pages/students/index','新增、编辑、切换学生。','一年级至六年级；有关联数据禁止删除。']], [3.3,7.0,6.7])
h2('（二）数据模型概览')
p('所有云端业务文档包含 ownerId 作为用户范围字段，并使用创建/更新时间记录生命周期。主关系为 users 1:N students，students 1:N wrong_questions；wrong_questions 1:N generated_questions；generated_questions 1:N practice_records。图片由 files 文档登记，OCR 与异步生成/导出任务放入 tasks；错题文档保存 sourceFileId，生成题保存源错题 ID 和版本，练习记录保存题目快照。云数据库集合名及字段详见第五章。')
h2('（三）接口定义')
p('小程序通过 services/api.js 将业务 action 统一映射到本地适配器或云函数调用。云函数请求以 action 和 data 组成事件；响应统一为 {ok, data, error, traceId}。成功时 data 为资源对象或数组；失败时 ok=false，error 包含稳定错误码和面向用户的提示，traceId 便于日志定位。以下列出主要接口契约，ID 字段均为字符串，时间字段为 ISO 时间或平台 Date 对象。')
table(['路径/动作','方法','请求字段（摘要）','返回字段（摘要）'],[
['user.bootstrap','POST /云函数调用','无业务参数；身份由微信上下文确定','user、currentStudent'],['student.list/create/update/select/delete','POST / action','create: name,grade；update/select/delete: studentId','学生数组/学生对象/{deleted:true}'],['question.create/list/detail/update/delete','POST / action','create/update: studentId,subject,questionText 等；list: studentId,subject,keyword,knowledgePointId,mastery','错题对象/列表/{deleted:true}'],['file.register / file.complete','POST / action','requestId、mimeType、size；完成时 fileId、上传路径、摘要','待上传或 ready 的图片登记对象'],['ocr.recognize / task.get','POST / action','fileId、subject、requestId；查询时 type、taskId/requestId','taskId、status、text 或 error'],['generation.create/list/update/confirm/delete','POST / action','sourceQuestionId、count、difficulty、requestId；编辑/确认传 generatedQuestionId','task、candidate questions、状态'],['practice.list/start/submit','POST / action','studentId；generatedQuestionId；answer、submissionId、questionVersion','题目（未含答案）/结果记录快照'],['practice.records/detail/grade','POST / action','studentId、recordId、开放题 resultStatus','记录数组、快照或更新后记录'],['export.create/list/detail/access','POST / action','studentId、questionIds、template、requestId；可选标题、留白及原图选项','任务状态、快照、文件信息/临时访问地址']], [3.8,2.4,5.5,5.3])
p('接口级错误包括 VALIDATION_ERROR（字段不合法）、NOT_FOUND（资源不可见或不存在）、CONFLICT（版本/请求冲突）、SOURCE_CHANGED（题源已变）、INVALID_STATUS（状态不允许）、HAS_RELATED_DATA（学生存在关联数据）、EXPORT_LIMIT（导出超过限制）以及服务不可用类错误。校验和归属检查放在服务端，页面错误文案只显示安全、可理解的信息。')

h1('五、数据库设计')
h2('（一）数据库使用说明')
p('项目不是强制依赖云数据库。当前默认 cloudEnvId 为空，学生、错题、生成题、练习记录、任务与文件索引由小程序本地持久化；本地图片保存在本地持久目录。配置云环境后由云函数写入集合，并以云存储保存原图和 PDF。切换本地与云端不会自动迁移数据。以下为云端模式集合设计，也是领域对象的逻辑结构说明。')
h2('（二）集合与字段')
table(['集合','主字段','说明与约束'],[
['users','_id, openid, displayName, currentStudentId, role, createdAt, updatedAt','openid 唯一对应登录身份；客户端返回前进行字段脱敏。'],['students','_id, ownerId, name, grade, createdAt, updatedAt','grade 为 1–6；删除前检查错题、生成题及练习记录。'],['wrong_questions','_id, ownerId, studentId, subject, grade, chapter, questionType, questionText, studentAnswer, correctAnswer, analysis, errorReason, knowledgePoints, knowledgePointIds, difficulty, mastery, sourceFileId, version, deletedAt, createdAt, updatedAt','subject 为 chinese/math；正文 1–5000 字；删除采用软删除；内容变化递增 version。'],['generated_questions','_id, ownerId, studentId, sourceQuestionId, sourceVersion, taskId, questionText, options, answer, analysis, knowledgePoints, difficulty, status, version, createdAt, updatedAt','status 为 draft/confirmed/deleted；确认前校验来源版本。'],['practice_records','_id, ownerId, studentId, generatedQuestionId, submissionId, answer, resultStatus, questionSnapshot, submittedAt, gradedAt','提交编号按用户幂等；快照用于历史展示，状态含 correct/wrong/ungraded。'],['files','_id, ownerId, requestId, mimeType, size, status, cloudFileId/path, sha256, createdAt, updatedAt','图片只接受 JPG/PNG，大小不超过 5 MB；ready 后才能绑定错题。'],['tasks','_id, ownerId, type, requestId, source/file IDs, status, result/error, expiresAt, createdAt, updatedAt','承载 generation、OCR、export 异步任务；记录完成、失败、超时。']], [3.0,7.0,7.0])
h2('（三）关联、索引与一致性')
p('建议为 users.openid 建唯一索引；学生和业务集合按 ownerId、studentId 建复合索引；wrong_questions 可按 ownerId、studentId、subject、deletedAt、createdAt 查询；generated_questions 按 ownerId、studentId、status、createdAt 查询；practice_records 按 ownerId、studentId、submittedAt 查询；tasks 按 ownerId、type、requestId 查询以恢复任务。关键词与知识点匹配目前包含服务端读取后过滤的逻辑，数据量增大后应评估分页、全文检索或独立知识点索引。')
p('所有业务查询都附加 ownerId，图片临时访问和 OCR 绑定也执行归属校验。错题软删除保留历史来源；学生删除采取拒绝策略，避免历史记录失去对象。生成批次与练习记录采用事务，并通过 requestId/submissionId 避免网络重试造成重复写入。云数据库访问权限应设为仅云函数可读写，防止客户端绕过业务校验直接读写集合。')

h1('六、关键功能实现')
h2('（一）图片录入与 OCR 校对')
p('实现流程为“选择图片—校验文件内容—持久化原图—登记文件—创建或恢复 OCR 任务—展示候选文字—人工确认—保存错题”。图片模块校验 MIME、文件头、实际大小和 5 MB 限额，再将微信临时路径迁移到持久路径，避免临时文件在页面重进后失效。云模式上传到云存储，OCR 服务端校验文件归属后才调用供应商；当前腾讯云适配器按通用印刷体识别接口返回文字行[6]。OCR 文本不能自动覆盖题目，而要经过用户编辑和确认；失败时原图保留，允许手动录入或显式重试。')
p('选择这一设计是因为小学作业图像常包含手写字、表格和运算式，OCR 只能作为录入辅助，不能保证内容准确。人工校对是一道低成本质量闸门；保留原图使结果可追溯；任务编号使断网后可以查询结果而不重复计费。供应商调用封装在适配器中，演示 OCR 会明确标记，真实密钥只在服务端配置。')
h2('（二）带审核的同类题生成')
p('生成模块由领域输入、模型适配器、结构校验、候选题存储和审核状态组成。请求包含题源、年级、学科、知识点、难度、数量和幂等 requestId。服务器读取题源并保存其版本，提示模型返回规范结构；随后验证 JSON、题数、字段完整性、重复题、答案与解析，并将候选题保存为 draft。页面允许修改候选题，确认时再次读取源错题并比较版本。只有 confirmed 题目出现在练习入口。纯演示模式只支持有限模板；其余类型明确返回不支持。')
p('不直接把模型输出作为正式练习，是因为模型可能生成错误答案、重复题或偏离年级的内容。审核状态把 AI 定位为草稿生成器而非权威出题者。题源版本防止模型运行期间或审核期间原错题变化后旧结果继续生效；事务保证一个批次不会留下部分写入；请求编号帮助客户端恢复丢失响应。')
h2('（三）练习判题与历史快照')
p('开始练习时服务端仅返回题干和作答所需字段，不返回 answer、analysis。提交接口验证 submissionId、题目状态和 questionVersion，在事务中判题并保存答案、结果、题目快照和提交时间。同一 submissionId 重试时返回原记录。整数单步算式可以标准化后自动判定；开放式语文题或应用题先记录为 ungraded，由家长查看快照并评分。编辑生成题会将状态退回 draft，但不会改写已经发生的练习快照。')
p('此设计避免客户端在作答前读取答案，也能应对网络超时重试和题目并发修改。开放题的合理表达不适合用简单字符串相等进行自动裁决，因此交给家长，降低误判风险。快照将“当时学生回答的题”与“当前题库内容”解耦，便于解释历史成绩。')
h2('（四）PDF 练习资料导出')
p('导出页面支持学生、学科、关键词筛选及跨筛选勾选。任务创建时服务端检查选择数量、学生一致性、题目归属和模板类型，并生成不可变内容快照。练习版快照剔除正确答案、学生答案、解析和错误原因；解析版可包含答案、知识点、解析及可选原图。云端使用嵌入中文字体的 PDF 文本渲染器；本地模式使用 Canvas 逐页绘图并封装 JPEG 页面。A4 页面布局支持长题换行和续页，并限制最多 60 页。')
p('导出任务和 PDF 生成可能耗时，故不让页面等待单次长请求；任务状态可恢复，重试使用请求编号和独立 attempt，避免旧任务覆盖新结果。练习版有意不嵌入原图，以免原图中已写答案泄露给学生。这里体现了按使用对象区分资料内容，而不是简单地把同一套字段打印两遍。')

h1('七、系统测试')
h2('（一）测试环境与结果')
p('测试使用 Node.js 内置测试运行器执行 tests/*.test.js[3]；云函数以模拟数据库和模拟微信上下文验证，不连接真实微信云环境或 OCR/AI 供应商。npm test 首次与检查命令同时启动时因共享规则同步脚本产生 EBUSY 文件占用；停止并串行执行后，测试正常完成。最终 npm test 结果为 110 项通过、0 项失败；npm run check 通过 9 个 WXML、10 个 WXSS、70 个 JavaScript 文件检查；npm run verify:pdf 为四种本地/云端、练习/解析样例均生成 2 页 PDF。')
h2('（二）测试用例表')
table(['编号','测试场景','预期结果','实际结果'],[
['T-01','学生姓名为空或长度超过 20；年级超出 1–6。','拒绝保存并返回校验错误。','自动化测试通过。'],['T-02','错题正文为空或超过 5000 字，或 studentId 属于其他用户。','拒绝写入，不能跨用户读取。','自动化测试通过。'],['T-03','上传非 JPG/PNG、MIME 与文件头不符或图片大于 5 MB。','上传前拒绝；原有表单数据保留。','边界测试通过。'],['T-04','OCR 返回空文本、超长内容、失败或同任务重复请求。','保留原图；失败可手动录入；同请求恢复原任务。','自动化测试通过。'],['T-05','AI 返回错误 JSON、数量不符、重复题、缺少答案/解析。','批次失败，不保存不完整候选题。','边界测试通过。'],['T-06','生成期间修改题源，再尝试确认候选题。','返回 SOURCE_CHANGED，需重新生成。','自动化测试通过。'],['T-07','草稿题启动练习，或用同 submissionId 重复提交。','草稿拒绝；重复提交返回同一条记录。','自动化测试通过。'],['T-08','练习版选择 0/21 题、跨学生选择或请求超过 60 页。','拒绝导出并提示范围；合法题生成 PDF。','边界及 PDF 样例通过。'],['T-09','有错题或历史记录时删除学生。','返回 HAS_RELATED_DATA，不删除档案。','自动化测试通过。'],['T-10','渲染中断、丢失响应后再次打开任务。','通过 taskId/requestId 恢复或重试，不覆盖有效结果。','自动化测试通过。']], [1.5,6.0,5.5,4.0])
h2('（三）边界测试结果与问题修复')
p('边界测试重点覆盖输入长度、年级范围、题目生成数量和完整性、图片格式及大小、题源版本、重复请求、跨用户访问、PDF 选题数和页数上限。测试夹具模拟临时图片路径、数据库事务失败和服务响应中断。测试表中的边界均对应当前仓库测试或领域断言，不表示真实设备和生产供应商已通过验收。')
p('开发过程中识别并处理了几类可靠性问题：微信临时图片 URL 在页面生命周期后可能不可用，因此先复制到持久路径再解码；重复点击和请求超时可能造成重复任务，因此为 OCR、生成、练习提交和导出增加请求编号及恢复逻辑；错题修改可能使已生成练习失去来源，因此增加来源版本检查；练习题被编辑后历史内容可能变化，因此记录完整快照；删除学生可能产生孤儿历史，因此增加关联数据检查；练习版原图可能露出答案，因此从练习快照排除原图和答案字段。上述处理均有相应自动化覆盖。')
p('仍未验证的范围包括微信开发者工具中的真实 UI 截图与相机权限、真机 Canvas 和 wx.openDocument 兼容性、真实云数据库权限配置、AI/OCR 供应商联通和输出教学质量，以及正式查重比例。提交课程前应在实际运行环境补齐截图、服务配置和查重报告。')

h1('八、总结与心得')
h2('（一）完成度')
p('项目已经实现从错题录入到复习资料导出的主要业务闭环，功能覆盖学生管理、错题管理、知识点分类、OCR 校对、AI/演示出题、候选审核、在线练习、历史快照及 PDF 生成。自动化测试和静态模板检查均通过，PDF 样例可生成。更准确地说，代码实现和模拟环境验证完成度较高，真实云环境部署、外部服务联通、真机体验与课程提交材料仍需验收。')
h2('（二）遗留问题')
p('第一，真实 AI/OCR 服务依赖账号、额度、网络和凭证，当前测试通过 mock 验证协议与边界，不能替代供应商联调。第二，默认本地存储与云端集合没有迁移工具，切换运行模式前需明确数据迁移路径。第三，列表关键词过滤在当前数据规模下可用，长期使用需进一步分页和检索优化。第四，知识点目录需由教学内容持续维护，模型分类仍应保留人工确认。第五，班级协作、复习计划、备份恢复和更广泛题型属于后续扩展。第六，课程要求的运行截图与正式查重报告尚需由实际工具和实际运行生成，本报告不虚构其结果。')
h2('（三）AI 协作的得失')
p('AI 协作适合用于快速梳理需求、生成测试场景、比较接口结构和起草文档，但模型输出不能直接作为事实或题目答案。项目实践中，所有 AI 生成内容都需要结构校验、来源绑定和人工审核；对接口、集合名、运行模式和测试数字则回到仓库代码与命令结果核验。有效之处是模型能快速提供候选实现和边界清单；不足之处是它可能遗漏模式差异、把规划中的功能写成已完成，或生成无法复现的引用与截图。因此开发者需要保留决策责任、逐项运行测试，并在文档中区分“已实现”“需配置”和“待验收”。')

h1('九、参考文献')
for s in [
'[1] 微信开放文档. 小程序框架与页面配置[EB/OL]. (访问日期: 2026-12-09). https://developers.weixin.qq.com/miniprogram/dev/framework/.',
'[2] 微信云开发. 云函数与云数据库文档[EB/OL]. (访问日期: 2026-12-09). https://developers.weixin.qq.com/miniprogram/dev/wxcloud/.',
'[3] Node.js Contributors. Test runner[EB/OL]. Node.js Documentation. (访问日期: 2026-12-09). https://nodejs.org/api/test.html.',
'[4] Hopding. pdf-lib: Create and modify PDF documents[EB/OL]. GitHub. (访问日期: 2026-12-09). https://github.com/Hopding/pdf-lib.',
'[5] 国家市场监督管理总局, 国家标准化管理委员会. 信息与文献 参考文献著录规则: GB/T 7714—2025[S]. 北京: 中国标准出版社, 2025.',
'[6] 腾讯云计算（北京）有限责任公司. 通用印刷体识别（GeneralBasic）[EB/OL]. 腾讯云 API 文档. (访问日期: 2026-12-09). https://cloud.tencent.com/document/product/866/33526.'
]: p(s,noindent=True)
p('正文中 [1]、[2] 用于说明小程序与云开发平台依据；[3]、[4] 对应 Node.js 测试运行器和 PDF 工具选型；[5] 对应现行参考文献著录规则；[6] 对应云端 OCR 能力来源。GB/T 7714—2025 自 2026 年 7 月 1 日起实施并代替 2015 版[5]。',noindent=True)

h1('十、附录')
h2('（一）源码结构摘录')
p('下列为便于复核的源码位置索引，实际源文件应以项目仓库版本为准。代码和本附录不计入正文字符数。',noindent=True)
code('miniprogram/pages/          小程序页面与交互\nminiprogram/services/api.js  本地/云端统一接口\nminiprogram/services/practice-domain.js  出题校验与判题\ncloudfunctions/api/index.js  云端 action 分发与归属检查\ncloudfunctions/api/image-service.js  图片登记及 OCR 任务\ncloudfunctions/api/export-service.js  PDF 导出任务\ntests/*.test.js              自动化测试')
h2('（二）关键 Prompt 记录')
p('以下为开发中使用的代表性提示词摘要，目的在于说明 AI 协作边界；不代表未经审查的模型输出直接进入系统。',noindent=True)
table(['场景','Prompt 摘要','程序侧约束'],[
['需求分析','请根据家长整理小学语数错题的场景，列出用户故事、MVP 与验收步骤，并区分当前版本和后续功能。','逐项对照仓库页面和现有功能，剔除未实现项。'],['生成练习','根据以下经校对的题目、年级、学科和知识点，生成指定数量的同类题；只返回约定 JSON，每题包含题干、答案、解析和难度。','服务端验证 JSON、数量、字段、重复内容和题源版本；用户确认后才能练习。'],['测试设计','围绕题目 CRUD、归属隔离、任务重试、版本冲突、图片限制和 PDF 页数边界，提出可复现的正常/异常测试用例。','测试在模拟环境执行；报告中注明真实服务和真机尚未覆盖。'],['文档编写','按课程项目文档结构撰写说明，区分已完成、可配置、未验证内容；不得编造测试、截图、查重率或参考来源。','开发者核实代码、命令输出、文献和最终版式。']], [2.5,8.0,7.0])
h2('（三）运行截图与源码截图')
p('正式提交时请在微信开发者工具或真机运行项目后，补充以下截图，并确保截图来自本项目实际运行状态：',noindent=True)
table(['编号','应补截图','建议内容'],[['A-1','运行截图：错题库首页','显示学生、筛选和实际错题列表。'],['A-2','运行截图：OCR 录入与校对','展示选中原图、识别文本及人工确认步骤。'],['A-3','运行截图：练习结果或复习记录','展示已确认题作答后的真实页面。'],['A-4','运行截图：PDF 预览','展示项目生成的 A4 练习版或解析版页面。'],['A-5','源码截图','微信开发者工具中展示关键页面/接口与云函数文件。']], [2.0,5.0,10.5])
p('本仓库未发现可证明上述界面在微信运行环境中实际显示的截图，因此本附录只列截图清单，不使用测试夹具图片或 PDF 样例冒充运行截图。插入截图后应添加图号、说明和生成日期。',noindent=True)
h2('（四）查重报告')
p('课程要求附正式查重报告且文字复制比不高于 20%。本项目目录未提供由学校认可系统生成的报告；本开发文档没有执行或伪造查重结果。提交前应使用课程指定系统检测最终正文，确认比例满足要求，并将报告原件置于本页之后或作为独立附件装订。',noindent=True)

# Footer page number field
footer=sec.footer.paragraphs[0]; footer.alignment=WD_ALIGN_PARAGRAPH.CENTER
footer.add_run('第 ')
fld=OxmlElement('w:fldSimple'); fld.set(qn('w:instr'),'PAGE'); footer._p.append(fld); footer.add_run(' 页')
d.core_properties.author='课程项目开发组'; d.core_properties.title='小学生语文数学错题知识库微信小程序开发文档'
d.save(OUT)
print(OUT)
