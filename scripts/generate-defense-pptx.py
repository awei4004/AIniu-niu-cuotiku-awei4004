from pathlib import Path
import zipfile, html, re
from xml.sax.saxutils import escape
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '小学生语文数学错题知识库_答辩.pptx'
PREVIEW = ROOT / 'tmp' / 'ppt-preview'
PREVIEW.mkdir(parents=True, exist_ok=True)
W, H = 1280, 720
EMU = 9525
NAVY = '#10233F'; NAVY2 = '#183657'; INK = '#172B46'; MUTED = '#60728A'
BG = '#F7F8F5'; WHITE = '#FFFFFF'; TEAL = '#12A89D'; CORAL = '#F17B62'
PALE = '#E3F3F0'; SAND = '#F3E8D5'; LINE = '#D9E0E7'; GOLD = '#E6B65C'
FONT_PATH = Path('C:/Windows/Fonts/simhei.ttf')
FONT_BOLD = Path('C:/Windows/Fonts/simhei.ttf')
FONT_FALLBACK = Path('C:/Windows/Fonts/simsun.ttc')

slides=[]
def slide(title, subtitle='', dark=False, section='项目答辩'):
    s={'title':title,'subtitle':subtitle,'dark':dark,'section':section,'items':[]}
    slides.append(s); return s
def rect(s,x,y,w,h,fill,stroke=None,r=0):
    s['items'].append({'kind':'rect','x':x,'y':y,'w':w,'h':h,'fill':fill,'stroke':stroke,'r':r})
def line(s,x1,y1,x2,y2,color=LINE,width=2):
    s['items'].append({'kind':'line','x':x1,'y':y1,'x2':x2,'y2':y2,'color':color,'width':width})
def txt(s,x,y,w,h,text,size=24,color=INK,bold=False,align='left',valign='top',fill=None,margin=0):
    s['items'].append({'kind':'text','x':x,'y':y,'w':w,'h':h,'text':text,'size':size,'color':color,'bold':bold,'align':align,'valign':valign,'fill':fill,'margin':margin})
def node(s,cx,cy,r,fill,stroke=None):
    s['items'].append({'kind':'ellipse','cx':cx,'cy':cy,'r':r,'fill':fill,'stroke':stroke})
def footer(s,n):
    c='#9FB2C5' if s['dark'] else '#718096'
    txt(s,64,680,400,20,'小学语文数学错题知识库',12,c)
    txt(s,1170,677,45,24,f'{n:02d}',13,c,align='right')
def header(s,n):
    c=WHITE if s['dark'] else INK
    txt(s,64,44,1150,46,s['title'],30,c,True)
    if s['subtitle']:
        txt(s,64,100,1150,50,s['subtitle'],16,'#C4D2DF' if s['dark'] else MUTED)
    footer(s,n)

# 1 Cover. The abstract paper and knowledge map are drawn as editable PowerPoint shapes.
s=slide('小学生语文数学\n错题知识库','课程项目答辩  ·  微信小程序',True)
rect(s,0,0,W,H,NAVY)
rect(s,0,0,13,H,'#173252')
txt(s,76,98,570,38,'课程项目答辩',17,'#72D6CB',True)
txt(s,76,178,610,170,'小学生语文数学\n错题知识库',44,WHITE,True)
txt(s,80,385,510,76,'让错题进入可检索、可练习、可回看的复习流程',21,'#D1DFEA')
line(s,80,506,550,506,'#41617D',2)
txt(s,80,530,500,32,'项目说明  ·  系统设计  ·  实现与测试',15,'#AFC1D1')
# illustration: paper stack on the right, hand-marked source becomes organized topics
rect(s,770,132,300,390,'#F5F1E7',None,18); rect(s,792,154,300,390,'#E9E5D9',None,18)
rect(s,748,112,300,390,WHITE,None,18)
txt(s,778,143,235,34,'错题记录',21,INK,True)
line(s,778,198,1008,198,'#CBD4DE',2)
for yy in [234,282,330,378]:
    node(s,790,yy,7,CORAL if yy==282 else '#C8D2DD')
    line(s,812,yy,988,yy,'#B8C4CF',3)
    line(s,812,yy+12,958,yy+12,'#DCE2E8',2)
line(s,1010,284,1100,284,TEAL,4); line(s,1100,284,1140,245,TEAL,4); line(s,1100,284,1142,326,TEAL,4)
node(s,1150,235,37,PALE,TEAL); node(s,1150,333,37,SAND,GOLD)
txt(s,1120,226,60,22,'知识点',12,INK,True,align='center'); txt(s,1120,324,60,22,'练习',13,INK,True,align='center')
for p in [(1090,284),(1120,245),(1120,325)]: node(s,*p,5,TEAL)
footer(s,1)

# 2 Opening: why the workflow matters.
s=slide('纸面错题难以变成持续复习','项目聚焦家庭作业中的错题归档、针对练习与历史回看')
header(s,2)
txt(s,76,184,480,35,'家长当前面对的整理成本',20,INK,True)
for i,(y,a,b) in enumerate([(242,'题目分散','作业本、试卷和照片各自保存'),(344,'复习难找','学生、知识点和错误原因缺少关联'),(446,'练习难追踪','抄题、出题与学习结果相互断开')]):
    txt(s,82,y,170,36,a,21,CORAL,True); txt(s,270,y,390,54,b,17,MUTED)
line(s,670,207,670,544,LINE,2)
txt(s,720,184,450,34,'本项目把流程连起来',20,INK,True)
steps=[('录入','手动或照片'),('归档','学生与知识点'),('练习','生成后审核'),('回看','记录与导出')]
for i,(a,b) in enumerate(steps):
    x=720+i*128
    node(s,x+38,290,30,[PALE,SAND,'#E8EDF4','#F9E5E0'][i],[TEAL,GOLD,NAVY2,CORAL][i])
    txt(s,x+5,278,66,26,a,15,INK,True,align='center')
    txt(s,x-14,338,105,48,b,14,MUTED,align='center')
    if i<3: line(s,x+69,290,x+110,290,'#9BAABA',2)
txt(s,724,442,435,65,'答辩重点：关键决策如何降低错录、错题和重复请求带来的风险。',18,INK,True)

# 3 Core workflow
s=slide('核心闭环从一条错题开始','每个阶段都保留用户校对或明确的状态边界')
header(s,3)
labels=[('01','录入错题','手动填写或图片识别'),('02','分类归档','学科、学生、知识点'),('03','生成候选题','模型输出先校验'),('04','家长确认','编辑后才开放练习'),('05','提交与回看','判题、快照、PDF')]
for i,(num,title,desc) in enumerate(labels):
    x=64+i*238
    txt(s,x,212,62,34,num,18,TEAL,True)
    line(s,x,250,x+172,250,TEAL if i<4 else CORAL,4)
    txt(s,x,282,206,34,title,20,INK,True)
    txt(s,x,333,190,56,desc,15,MUTED)
    if i<4: line(s,x+178,250,x+221,250,'#95A4B3',2)
rect(s,64,466,1150,1,LINE)
txt(s,68,500,1100,70,'业务原则：图片识别结果可校对，生成题需要确认，作答前隐藏答案，历史记录保留当时题目。',20,INK,True)

# 4 Scope
s=slide('第一版覆盖复习闭环，协作能力留待后续','需求按核心 MVP、增强功能和后续版本分层')
header(s,4)
line(s,455,190,455,574,LINE,2); line(s,840,190,840,574,LINE,2)
txt(s,68,192,330,36,'核心 MVP',23,TEAL,True)
txt(s,68,248,330,250,'学生管理\n手动错题管理\n筛选与知识点检索\n同类题生成和审核\n在线练习与历史记录',18,INK)
txt(s,500,192,300,36,'增强能力',23,CORAL,True)
txt(s,500,248,305,250,'图片上传与 OCR 校对\n原图查看\n练习版 / 解析版 PDF\n任务恢复与重试',18,INK)
txt(s,885,192,310,36,'后续版本',23,MUTED,True)
txt(s,885,248,320,250,'教师和班级协作\n学生独立账号\n复杂公式识别与自动批改\n学习计划及统计分析',18,INK)
txt(s,68,560,1120,30,'当前代码包含阶段一至五的演示闭环；云端真实服务需单独配置和联通验收。',15,MUTED)

# 5 architecture
s=slide('本地与云端共用同一业务闭环','运行模式由配置选择；供应商密钥留在服务端')
header(s,5)
rect(s,74,174,1128,94,'#E8EDF4',None,10)
txt(s,105,193,1065,38,'微信小程序页面',24,INK,True,align='center')
txt(s,120,236,1030,26,'错题库  /  图片录入  /  生成与确认  /  练习与记录  /  PDF 导出',15,MUTED,align='center')
line(s,640,268,640,311,'#71849B',3)
line(s,350,311,930,311,'#71849B',3); line(s,350,311,350,340,'#71849B',3); line(s,930,311,930,340,'#71849B',3)
txt(s,116,332,440,35,'本地模式',23,TEAL,True,align='center')
txt(s,725,332,420,35,'云开发模式',23,CORAL,True,align='center')
rect(s,100,382,500,110,WHITE,LINE,6); rect(s,680,382,500,110,WHITE,LINE,6)
txt(s,126,400,448,76,'微信本地缓存\n电脑 Node.js 服务连接 AI/OCR',17,INK,align='center')
txt(s,708,400,448,76,'云函数 action 分发\n云数据库、云存储与服务端适配器',17,INK,align='center')
line(s,350,492,350,526,TEAL,3); line(s,930,492,930,526,CORAL,3)
txt(s,125,533,450,48,'本地数据和电脑任务均不自动迁移',14,MUTED,align='center')
txt(s,705,533,450,48,'集合权限设为仅云函数读写',14,MUTED,align='center')

# 6 three design decisions
s=slide('三个实现决策守住内容质量与数据一致性','重点是把高不确定性环节变为可校对、可恢复的状态流程')
header(s,6)
cols=[('A','OCR 先校对','识别文本先作为候选值。\n用户确认后才填入题目。','原图保留，失败仍可手动录入。',TEAL),
      ('B','生成题先审核','模型结果通过结构校验后保存为草稿。\n家长确认后才进入练习。','题源版本变化时，旧草稿不能确认。',CORAL),
      ('C','练习保留快照','提交前隐藏答案和解析。\n提交后记录题目快照。','开放式答案由家长判定。',NAVY2)]
for i,(letter,title,desc,why,color) in enumerate(cols):
    x=72+i*400
    txt(s,x,190,70,54,letter,32,color,True)
    line(s,x,251,x+300,251,color,4)
    txt(s,x,282,330,42,title,23,INK,True)
    txt(s,x,341,330,92,desc,17,INK)
    txt(s,x,470,330,72,why,15,MUTED)
txt(s,76,590,1120,38,'可靠性机制：requestId / submissionId 幂等，任务状态可查询，关键写入使用事务。',16,INK,True)

# 7 Data and interfaces
s=slide('核心数据以用户和学生为边界','云端集合按 ownerId 校验归属，任务与记录独立保存')
header(s,7)
entities=[('users','openid'),('students','ownerId'),('wrong_questions','studentId / version'),('generated_questions','sourceQuestionId / status'),('practice_records','snapshot / resultStatus')]
xs=[64,294,524,754,984]
for i,(name,sub) in enumerate(entities):
    rect(s,xs[i],230,195,105,WHITE,LINE,5)
    txt(s,xs[i]+8,248,179,32,name,15,INK,True,align='center')
    txt(s,xs[i]+8,292,179,30,sub,12,MUTED,align='center')
    if i<4: line(s,xs[i]+195,282,xs[i+1],282,TEAL,2)
txt(s,64,392,490,36,'异步任务与文件',20,INK,True)
txt(s,64,442,480,78,'tasks：OCR、出题和导出状态\nfiles：原图归属、大小、摘要和状态',16,MUTED)
line(s,615,388,615,585,LINE,2)
txt(s,680,392,500,36,'接口统一请求与返回',20,INK,True)
txt(s,680,442,520,118,'请求：action + data\n返回：ok + data + error + traceId\n主要 action：question.*、generation.*、practice.*、ocr.*、export.*',16,MUTED)

# 8 PDF
s=slide('PDF 同时服务学生练习和家长讲评','两种模板基于不可变快照生成，避免导出内容随源题变化')
header(s,8)
txt(s,76,190,490,38,'练习版',23,TEAL,True)
line(s,76,242,570,242,TEAL,4)
txt(s,82,276,440,150,'包含题目与作答留白\n隐藏答案、解析和错误原因\n不附原图，避免图片内答案泄露',17,INK)
txt(s,706,190,490,38,'解析版',23,CORAL,True)
line(s,706,242,1190,242,CORAL,4)
txt(s,712,276,440,150,'包含参考答案、学生答案与解析\n可选附加已审核原图\n用于家长或教师讲评',17,INK)
# schematic sheets
rect(s,200,460,250,146,'#E8EDF4',None,8); rect(s,182,444,250,146,WHITE,LINE,4)
for yy in (480,510,540,570): line(s,210,yy,400,yy,'#C6D0DA',3)
txt(s,215,420,185,28,'A4 / 最多 60 页',14,MUTED,align='center')
rect(s,827,460,250,146,'#F6E8E4',None,8); rect(s,809,444,250,146,WHITE,LINE,4)
for yy in (480,510,540,570): line(s,837,yy,1027,yy,'#C6D0DA',3)
line(s,840,532,1030,532,CORAL,4)
txt(s,842,420,185,28,'长题换行并分页',14,MUTED,align='center')

# 9 testing
s=slide('自动化验证覆盖 110 个业务与边界场景','模拟环境通过，真机与真实供应商仍需单独验收')
header(s,9)
txt(s,80,190,360,80,'110',58,TEAL,True)
txt(s,84,270,360,30,'自动化测试通过',18,INK,True)
line(s,465,185,465,560,LINE,2)
txt(s,520,190,570,36,'检查结果',21,INK,True)
txt(s,524,247,630,142,'9 个 WXML 编译通过\n10 个 WXSS 编译通过\n70 个 JavaScript 语法检查通过\n4 类 PDF 样例均生成 2 页 A4 文档',17,INK)
line(s,80,465,1190,465,LINE,2)
txt(s,84,500,260,30,'已覆盖的边界',17,CORAL,True)
txt(s,330,500,850,78,'图片格式与大小、归属隔离、重复请求、题源版本、练习判题、导出数量与页数限制。',16,MUTED)
txt(s,84,607,1100,32,'测试使用模拟数据库与供应商响应，不代表真实云部署或 AI 输出质量已验收。',14,MUTED)

# 10 limitations and conclusion
s=slide('代码闭环已完成，外部环境还需最后验收','把已实现能力和需要现场验证的事项分开说明')
header(s,10)
txt(s,76,188,480,36,'已完成',22,TEAL,True); line(s,76,238,560,238,TEAL,4)
txt(s,82,272,465,170,'学生与错题管理\n同类题审核、练习与历史\n图片校对及知识点分类\nA4 PDF 练习版和解析版',17,INK)
txt(s,676,188,520,36,'待现场验收',22,CORAL,True); line(s,676,238,1190,238,CORAL,4)
txt(s,682,272,490,200,'真实模型 / OCR 账号联通\n云数据库部署与权限配置\n开发者工具及真机截图\n正式查重报告（文字复制比 ≤20%）',17,INK)
line(s,76,535,1195,535,LINE,2)
txt(s,82,568,1090,58,'项目价值：把散落的错题串成可以校对、练习和回看的复习流程。',22,INK,True)

# 11 Q&A
s=slide('谢谢','问题交流',True)
rect(s,0,0,W,H,NAVY)
txt(s,90,208,900,80,'谢谢',56,WHITE,True)
txt(s,96,312,760,42,'欢迎提问',25,'#72D6CB',True)
line(s,96,396,570,396,'#41617D',3)
txt(s,96,427,880,65,'演示建议：先走通错题到练习记录，再展示图片校对和 PDF 导出。',17,'#C4D2DF')
node(s,1050,270,92,'#183B5B','#2E5D79'); node(s,1050,270,52,PALE,TEAL); node(s,1050,270,19,TEAL)
line(s,1050,270,1155,200,TEAL,5); line(s,1050,270,1160,352,CORAL,5); node(s,1160,200,17,CORAL); node(s,1165,355,17,GOLD)
footer(s,11)

def emu(v): return str(int(round(v*EMU)))
def color(v): return v.lstrip('#').upper()
def xfrm(x,y,w,h): return f'<a:xfrm><a:off x="{emu(x)}" y="{emu(y)}"/><a:ext cx="{emu(w)}" cy="{emu(h)}"/></a:xfrm>'
def fill_xml(c): return '<a:solidFill><a:srgbClr val="'+color(c)+'"/></a:solidFill>' if c else '<a:noFill/>'
def line_xml(c=None,width=1): return '<a:ln w="'+str(int(width*12000))+'">'+fill_xml(c)+'</a:ln>' if c else '<a:ln><a:noFill/></a:ln>'
def run_xml(text,size,clr,bold=False,font='Microsoft YaHei'):
    return f'<a:r><a:rPr lang="zh-CN" sz="{int(size*100)}" b="{1 if bold else 0}" dirty="0"><a:solidFill><a:srgbClr val="{color(clr)}"/></a:solidFill><a:latin typeface="{font}"/><a:ea typeface="{font}"/><a:cs typeface="{font}"/></a:rPr><a:t xml:space="preserve">{escape(text)}</a:t></a:r>'
def shape_xml(item,idx):
    if item['kind']=='line':
        x=min(item['x'],item['x2']); y=min(item['y'],item['y2']); w=max(abs(item['x2']-item['x']),1); h=max(abs(item['y2']-item['y']),1)
        flipx=item['x2']<item['x']; flipy=item['y2']<item['y']
        geom=f'<a:xfrm flipH="{int(flipx)}" flipV="{int(flipy)}"><a:off x="{emu(x)}" y="{emu(y)}"/><a:ext cx="{emu(w)}" cy="{emu(h)}"/></a:xfrm>'
        return f'<p:sp><p:nvSpPr><p:cNvPr id="{idx}" name="Line {idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>{geom}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>{line_xml(item["color"],item["width"])}</p:spPr></p:sp>'
    if item['kind']=='ellipse':
        x=item['cx']-item['r']; y=item['cy']-item['r']; w=h=item['r']*2; geom='ellipse'
    else:
        x=item['x']; y=item['y']; w=item['w']; h=item['h']; geom='roundRect' if item.get('r',0) else 'rect'
    if item['kind']!='text':
        return f'<p:sp><p:nvSpPr><p:cNvPr id="{idx}" name="Shape {idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>{xfrm(x,y,w,h)}<a:prstGeom prst="{geom}"><a:avLst/></a:prstGeom>{fill_xml(item.get("fill"))}{line_xml(item.get("stroke"),1)}</p:spPr></p:sp>'
    fill=fill_xml(item.get('fill'))
    paras=[]
    for ln in item['text'].split('\n'):
        align={'left':'l','center':'ctr','right':'r'}[item.get('align','left')]
        paras.append(f'<a:p><a:pPr algn="{align}" marL="0" indent="0"/><a:r><a:rPr lang="zh-CN" sz="{int(item["size"]*100)}" b="{1 if item.get("bold") else 0}" dirty="0"><a:solidFill><a:srgbClr val="{color(item["color"])}"/></a:solidFill><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Microsoft YaHei"/></a:rPr><a:t xml:space="preserve">{escape(ln)}</a:t></a:r><a:endParaRPr lang="zh-CN" sz="{int(item["size"]*100)}"/></a:p>')
    anchor={'top':'t','middle':'ctr','bottom':'b'}.get(item.get('valign'),'t')
    return f'<p:sp><p:nvSpPr><p:cNvPr id="{idx}" name="Text {idx}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>{xfrm(x,y,w,h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>{fill}<a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" anchor="{anchor}" lIns="{emu(item.get("margin",0))}" rIns="{emu(item.get("margin",0))}" tIns="0" bIns="0"><a:spAutoFit/></a:bodyPr><a:lstStyle/>{"".join(paras)}</p:txBody></p:sp>'

def slide_xml(s):
    shapes=[]
    for idx,item in enumerate(s['items'],2): shapes.append(shape_xml(item,idx))
    return f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>{''.join(shapes)}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'''

def pil_color(c): return tuple(int(c.lstrip('#')[i:i+2],16) for i in (0,2,4))
def pil_font(sz,bold=False):
    path=FONT_BOLD if bold else FONT_PATH
    try:return ImageFont.truetype(str(path),int(sz*2))
    except:return ImageFont.truetype(str(FONT_FALLBACK),int(sz*2))
def render_preview(s,index):
    im=Image.new('RGB',(W*2,H*2),pil_color(BG)); d=ImageDraw.Draw(im)
    for it in s['items']:
        k=it['kind']
        if k=='rect':
            box=(int(it['x']*2),int(it['y']*2),int((it['x']+it['w'])*2),int((it['y']+it['h'])*2))
            d.rounded_rectangle(box,radius=it.get('r',0)*2,fill=pil_color(it['fill']) if it.get('fill') else None,outline=pil_color(it['stroke']) if it.get('stroke') else None,width=2)
        elif k=='ellipse':
            r=it['r']; box=(int((it['cx']-r)*2),int((it['cy']-r)*2),int((it['cx']+r)*2),int((it['cy']+r)*2))
            d.ellipse(box,fill=pil_color(it['fill']) if it.get('fill') else None,outline=pil_color(it['stroke']) if it.get('stroke') else None,width=2)
        elif k=='line': d.line((it['x']*2,it['y']*2,it['x2']*2,it['y2']*2),fill=pil_color(it['color']),width=max(1,int(it['width']*2)))
        elif k=='text':
            f=pil_font(it['size'],it.get('bold',False)); lines=it['text'].split('\n'); y=it['y']*2
            if it.get('valign')=='middle': y+=(it['h']*2-len(lines)*it['size']*2*1.3)/2
            for ln in lines:
                x=it['x']*2+it.get('margin',0)*2
                if it.get('align')=='center': x=(it['x']+it['w']/2)*2-d.textbbox((0,0),ln,font=f)[2]/2
                elif it.get('align')=='right': x=(it['x']+it['w']-it.get('margin',0))*2-d.textbbox((0,0),ln,font=f)[2]
                d.text((x,y),ln,font=f,fill=pil_color(it['color'])); y+=it['size']*2*1.35
    im.resize((1280,720),Image.Resampling.LANCZOS).save(PREVIEW/f'slide-{index:02}.png')

for i,s in enumerate(slides,1): render_preview(s,i)

ctypes=''.join(f'<Override PartName="/ppt/slides/slide{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>' for i in range(1,len(slides)+1))
pres_ids=''.join(f'<p:sldId id="{255+i}" r:id="rId{i+2}"/>' for i in range(1,len(slides)+1))
pres_rels='<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' + ''.join(f'<Relationship Id="rId{i+2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide{i}.xml"/>' for i in range(1,len(slides)+1))
slide_rels='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>'''
with zipfile.ZipFile(OUT,'w',zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml',f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>{ctypes}</Types>''')
    z.writestr('_rels/.rels','''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>''')
    z.writestr('ppt/presentation.xml',f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>{pres_ids}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="zh-CN" sz="1800"><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/></a:defRPr></a:defPPr></p:defaultTextStyle></p:presentation>''')
    z.writestr('ppt/_rels/presentation.xml.rels',f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{pres_rels}</Relationships>''')
    z.writestr('ppt/theme/theme1.xml','''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Wrong Question Library"><a:themeElements><a:clrScheme name="Custom"><a:dk1><a:srgbClr val="10233F"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="172B46"/></a:dk2><a:lt2><a:srgbClr val="F7F8F5"/></a:lt2><a:accent1><a:srgbClr val="12A89D"/></a:accent1><a:accent2><a:srgbClr val="F17B62"/></a:accent2><a:accent3><a:srgbClr val="E6B65C"/></a:accent3><a:accent4><a:srgbClr val="183657"/></a:accent4><a:accent5><a:srgbClr val="D9E0E7"/></a:accent5><a:accent6><a:srgbClr val="60728A"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Microsoft YaHei"><a:majorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/></a:majorFont><a:minorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/></a:minorFont></a:fontScheme><a:fmtScheme name="Simple"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>''')
    z.writestr('ppt/slideMasters/slideMaster1.xml','''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/><p:sldLayoutIdLst><p:sldLayoutId id="1" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>''')
    z.writestr('ppt/slideMasters/_rels/slideMaster1.xml.rels','''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>''')
    z.writestr('ppt/slideLayouts/slideLayout1.xml','''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>''')
    z.writestr('ppt/slideLayouts/_rels/slideLayout1.xml.rels','''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>''')
    for i,s in enumerate(slides,1):
        z.writestr(f'ppt/slides/slide{i}.xml',slide_xml(s))
        z.writestr(f'ppt/slides/_rels/slide{i}.xml.rels',slide_rels)

with zipfile.ZipFile(OUT) as z:
    assert z.testzip() is None
    assert len([n for n in z.namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml',n)])==len(slides)
print(f'Created {OUT} with {len(slides)} editable slides')
