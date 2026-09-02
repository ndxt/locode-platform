# -*- coding: utf-8 -*-
"""根据 ppt-outline-v2.md（V3 四章架构）生成 乐扣宣传260902.pptx。

25 页 = 封面 1 + 目录 1 + 节标题 4 + 内容 18 + 结尾 1。
样式沿用 V2 深蓝主题（build_ppt_v2.py）。
"""
import os
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn

# ---- 主题配色 ----
INK    = RGBColor(0x1A, 0x1F, 0x36)   # 深墨蓝（主文字/深底）
BRAND  = RGBColor(0x2B, 0x5C, 0xE6)   # 品牌蓝
ACCENT = RGBColor(0x18, 0xB8, 0xA6)   # 青绿点缀
GOLD   = RGBColor(0xF2, 0xA6, 0x2E)   # 暖金
GREY   = RGBColor(0x5B, 0x61, 0x72)   # 次要文字
LIGHT  = RGBColor(0xF4, 0xF6, 0xFB)   # 浅底
WHITE  = RGBColor(0xFF, 0xFF, 0xFF)
CARD   = RGBColor(0xEE, 0xF2, 0xFC)   # 卡片底
SKY    = RGBColor(0xB9, 0xC6, 0xF0)   # 深底上的浅色文字

FONT = "Microsoft YaHei"

prs = Presentation()
prs.slide_width  = Inches(13.333)
prs.slide_height = Inches(7.5)
SW, SH = prs.slide_width, prs.slide_height
BLANK = prs.slide_layouts[6]

FOOTER_TEXT = "乐扣 Locode · 政企智能研发平台"


def _set_font(run, size, color, bold=False, name=FONT):
    run.font.size = Pt(size)
    run.font.color.rgb = color
    run.font.bold = bold
    run.font.name = name
    rPr = run._r.get_or_add_rPr()
    ea = rPr.find(qn('a:ea'))
    if ea is None:
        ea = rPr.makeelement(qn('a:ea'), {})
        rPr.append(ea)
    ea.set('typeface', name)


def add_slide():
    return prs.slides.add_slide(BLANK)


def rect(slide, x, y, w, h, fill=None, line=None, shape=MSO_SHAPE.RECTANGLE):
    sp = slide.shapes.add_shape(shape, x, y, w, h)
    sp.shadow.inherit = False
    if fill is None:
        sp.fill.background()
    else:
        sp.fill.solid(); sp.fill.fore_color.rgb = fill
    if line is None:
        sp.line.fill.background()
    else:
        sp.line.color.rgb = line; sp.line.width = Pt(1)
    return sp


def textbox(slide, x, y, w, h, anchor=MSO_ANCHOR.TOP):
    tb = slide.shapes.add_textbox(x, y, w, h)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = 0; tf.margin_right = 0
    tf.margin_top = 0; tf.margin_bottom = 0
    return tf


def para(tf, text, size, color, bold=False, align=PP_ALIGN.LEFT,
         space_after=6, space_before=0, first=False, level=0):
    p = tf.paragraphs[0] if first and not tf.paragraphs[0].runs else tf.add_paragraph()
    p.alignment = align
    p.space_after = Pt(space_after)
    p.space_before = Pt(space_before)
    p.level = level
    r = p.add_run(); r.text = text
    _set_font(r, size, color, bold)
    return p


def footer(slide, idx):
    tf = textbox(slide, Inches(0.5), Inches(7.05), Inches(9), Inches(0.35))
    para(tf, FOOTER_TEXT, 9, GREY, first=True)
    tf2 = textbox(slide, Inches(11.5), Inches(7.05), Inches(1.3), Inches(0.35))
    para(tf2, str(idx), 9, GREY, align=PP_ALIGN.RIGHT, first=True)


def content_header(slide, kicker, title):
    """内容页统一页眉：左侧竖条 + 小标签 + 大标题"""
    rect(slide, Inches(0.5), Inches(0.55), Inches(0.12), Inches(0.9), fill=BRAND)
    tf = textbox(slide, Inches(0.78), Inches(0.5), Inches(11.5), Inches(1.0))
    para(tf, kicker, 12, ACCENT, bold=True, first=True, space_after=2)
    para(tf, title, 30, INK, bold=True, space_after=0)
    rect(slide, Inches(0.78), Inches(1.55), Inches(11.9), Pt(2), fill=CARD)


# ---------- 1. 封面 ----------
def slide_cover():
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=INK)
    rect(s, Inches(8.6), 0, Inches(4.8), SH, fill=BRAND, shape=MSO_SHAPE.PARALLELOGRAM)
    rect(s, Inches(10.8), 0, Inches(3.0), SH, fill=ACCENT, shape=MSO_SHAPE.PARALLELOGRAM)
    tf = textbox(s, Inches(0.9), Inches(1.7), Inches(8.2), Inches(3.4))
    para(tf, "低代码平台 + AI Agent + 软件研发生命周期管理", 15, ACCENT, bold=True,
         first=True, space_after=16)
    para(tf, "乐扣 Locode", 54, WHITE, bold=True, space_after=2)
    para(tf, "政企智能研发平台", 40, WHITE, bold=True, space_after=16)
    para(tf, "让 AI 在受治理的平台上造应用", 20, WHITE, space_after=6)
    para(tf, "说清需求，AI 交付可运行、可审计、可持续演进的业务系统", 14, SKY)
    tags = ["政企办公与审批", "数据治理", "投资与项目管理", "行业生产运营"]
    x = Inches(0.9)
    for t in tags:
        chip = rect(s, x, Inches(5.7), Inches(1.85), Inches(0.5), fill=None, line=ACCENT,
                    shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        ctf = chip.text_frame; ctf.word_wrap = True
        ctf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = ctf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
        r = p.add_run(); r.text = t; _set_font(r, 12, WHITE, bold=True)
        x += Inches(2.05)


# ---------- 2. 目录 ----------
def slide_toc():
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=WHITE)
    rect(s, 0, 0, Inches(4.3), SH, fill=INK)
    tf = textbox(s, Inches(0.6), Inches(2.6), Inches(3.4), Inches(2))
    para(tf, "目录", 40, WHITE, bold=True, first=True, space_after=6)
    para(tf, "CONTENTS", 14, ACCENT, bold=True)
    items = [
        ("01", "市场与定位", "为什么有机会，我们做什么"),
        ("02", "核心优势", "凭什么我们赢"),
        ("03", "平台能力", "东西已经做到哪"),
        ("04", "落地与价值", "用在哪，值多少"),
    ]
    y = Inches(1.3)
    for num, t, d in items:
        ntf = textbox(s, Inches(4.8), y, Inches(1.1), Inches(1.1), anchor=MSO_ANCHOR.MIDDLE)
        para(ntf, num, 30, BRAND, bold=True, first=True)
        ttf = textbox(s, Inches(6.1), y, Inches(6.6), Inches(1.1), anchor=MSO_ANCHOR.MIDDLE)
        para(ttf, t, 22, INK, bold=True, first=True, space_after=3)
        para(ttf, d, 13, GREY)
        y += Inches(1.25)


# ---------- 章节分隔页 ----------
def slide_section(num, title, subtitle):
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=INK)
    rect(s, 0, Inches(3.15), SW, Inches(1.2), fill=BRAND)
    tf = textbox(s, Inches(0.9), Inches(1.4), Inches(11.5), Inches(1.6))
    para(tf, num, 60, ACCENT, bold=True, first=True, space_after=0)
    tf2 = textbox(s, Inches(0.95), Inches(3.25), Inches(11.5), Inches(1.0),
                  anchor=MSO_ANCHOR.MIDDLE)
    para(tf2, title, 34, WHITE, bold=True, first=True)
    tf3 = textbox(s, Inches(0.95), Inches(4.55), Inches(11.5), Inches(0.8))
    para(tf3, subtitle, 16, SKY, first=True)
    return s


# ---------- 通用：卡片内容页 ----------
def slide_cards(kicker, title, headline, cards, idx, ncol=2, note=None):
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=WHITE)
    content_header(s, kicker, title)
    if headline:
        htf = textbox(s, Inches(0.78), Inches(1.68), Inches(11.9), Inches(0.5))
        para(htf, headline, 15, BRAND, bold=True, first=True)
    top = Inches(2.2)
    gap = Inches(0.3)
    total_w = Inches(11.9)
    cw = Emu(int((total_w - gap*(ncol-1)) / ncol))
    nrow = (len(cards) + ncol - 1) // ncol
    avail_h = Inches(4.3) if note else Inches(4.55)
    ch = Emu(int((avail_h - gap*(nrow-1)) / nrow))
    for i, (ct, pts) in enumerate(cards):
        r, c = divmod(i, ncol)
        x = Emu(int(Inches(0.78) + c*(cw+gap)))
        y = Emu(int(top + r*(ch+gap)))
        rect(s, x, y, cw, ch, fill=LIGHT)
        rect(s, x, y, Inches(0.1), ch, fill=ACCENT)
        tf = textbox(s, Emu(int(x+Inches(0.32))), Emu(int(y+Inches(0.2))),
                     Emu(int(cw-Inches(0.55))), Emu(int(ch-Inches(0.36))))
        para(tf, ct, 16, INK, bold=True, first=True, space_after=6)
        for pt in pts:
            p = para(tf, pt, 11.5, GREY, space_after=4)
            p.line_spacing = 1.05
    if note:
        ntf = textbox(s, Inches(0.78), Emu(int(top + avail_h + Inches(0.12))),
                      Inches(11.9), Inches(0.4))
        para(ntf, note, 13, BRAND, bold=True, first=True)
    footer(s, idx)
    return s


# ---------- 通用：要点页 ----------
def slide_bullets(kicker, title, headline, bullets, idx):
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=WHITE)
    content_header(s, kicker, title)
    if headline:
        htf = textbox(s, Inches(0.78), Inches(1.68), Inches(11.9), Inches(0.5))
        para(htf, headline, 15, BRAND, bold=True, first=True)
    tf = textbox(s, Inches(0.9), Inches(2.35), Inches(11.6), Inches(4.4))
    first = True
    for lead, rest in bullets:
        p = para(tf, "", 14, INK, first=first, space_after=10)
        first = False
        r1 = p.add_run(); r1.text = "▪ " + lead
        _set_font(r1, 15, INK, bold=True)
        if rest:
            r2 = p.add_run(); r2.text = "  " + rest
            _set_font(r2, 13, GREY)
        p.line_spacing = 1.12
    footer(s, idx)
    return s


# ---------- 通用：对比表格页 ----------
def slide_table(kicker, title, headline, headers, rows, col_widths, idx, note=None,
                font_size=11.5):
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=WHITE)
    content_header(s, kicker, title)
    if headline:
        htf = textbox(s, Inches(0.78), Inches(1.68), Inches(11.9), Inches(0.55))
        para(htf, headline, 14.5, BRAND, bold=True, first=True)
    nrows, ncols = len(rows)+1, len(headers)
    left, top = Inches(0.78), Inches(2.25)
    height = Inches(3.9) if note else Inches(4.3)
    gt = s.shapes.add_table(nrows, ncols, left, top, Inches(11.9), height).table
    for ci, w in enumerate(col_widths):
        gt.columns[ci].width = Inches(w)
    for c in range(ncols):
        cell = gt.cell(0, c)
        cell.fill.solid(); cell.fill.fore_color.rgb = BRAND
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        cell.margin_left = Inches(0.15)
        p = cell.text_frame.paragraphs[0]
        r = p.add_run(); r.text = headers[c]; _set_font(r, 13, WHITE, bold=True)
    for ri, row in enumerate(rows, start=1):
        bg = LIGHT if ri % 2 else WHITE
        for ci, val in enumerate(row):
            cell = gt.cell(ri, ci)
            cell.fill.solid(); cell.fill.fore_color.rgb = bg
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_left = Inches(0.15)
            cell.margin_top = Inches(0.03); cell.margin_bottom = Inches(0.03)
            p = cell.text_frame.paragraphs[0]
            r = p.add_run(); r.text = val
            _set_font(r, font_size, INK if ci in (0, ncols-1) else GREY,
                      bold=(ci in (0, ncols-1)))
    if note:
        ntf = textbox(s, Inches(0.78), Inches(6.35), Inches(11.9), Inches(0.5))
        para(ntf, note, 13.5, BRAND, bold=True, first=True)
    footer(s, idx)
    return s


# ---------- 结尾页 ----------
def slide_closing():
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=INK)
    rect(s, Inches(0.9), Inches(1.15), Inches(2.2), Inches(0.12), fill=ACCENT)
    tf = textbox(s, Inches(0.9), Inches(1.5), Inches(11.5), Inches(1.2))
    para(tf, "为什么是现在，为什么是乐扣", 34, WHITE, bold=True, first=True)
    cards = [
        ("对客户", "AI 的效率 + 政企的安全，一份投入同时拿到；交付周期从周级到小时级。"),
        ("对投资者", "通用 AI 编程是红海，政企受治理 AI 平台是蓝海；领域知识与过程资产构成持续增长的护城河。"),
    ]
    x = Inches(0.9)
    for ct, body in cards:
        rect(s, x, Inches(2.9), Inches(5.55), Inches(1.9), fill=RGBColor(0x24, 0x2B, 0x49),
             shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        ctf = textbox(s, Emu(int(x+Inches(0.35))), Inches(3.15), Inches(4.9), Inches(1.5))
        para(ctf, ct, 17, ACCENT, bold=True, first=True, space_after=8)
        p = para(ctf, body, 13.5, WHITE, space_after=0)
        p.line_spacing = 1.25
        x += Inches(5.95)
    tf2 = textbox(s, Inches(0.9), Inches(5.35), Inches(11.5), Inches(1.2))
    para(tf2, "让 AI 在受治理的平台上造应用", 22, WHITE, bold=True, first=True, space_after=8)
    para(tf2, "乐扣 Locode · 政企智能研发平台 · 欢迎垂询与洽谈", 13, SKY)


# ================= 组装 =================

slide_cover()   # 1
slide_toc()     # 2

# ---- 一、市场与定位 ----
slide_section("01", "市场与定位", "为什么有机会，我们做什么")          # 3

slide_bullets("01 · 市场与定位", "AI 编程爆发，政企交付的鸿沟就是机会",
    "政企市场需要的不是更快的编程工具，而是让 AI 在受治理的体系内干活的平台",
    [("AI 编程工具已经点燃开发者市场", "Claude Code、Codex 等让“写代码”快了 10 倍。"),
     ("但政企交付的瓶颈从来不在写代码", "需求说不清、返工率高；权限 / 流程 / 组织架构重复建设。"),
     ("AI 生成的代码无人敢审、无人敢维护", "交付后即成“技术债”，安全边界无从谈起。"),
     ("信创合规、等保审计是硬底线", "通用 AI 工具给不出保证。"),
     ("结论：空白市场清晰可见", "“受治理的 AI 研发平台”尚无强势玩家，窗口正在打开。")],
    4)                                                                  # 4

slide_cards("01 · 市场与定位", "我们是谁：20 年政企积累，四级跃迁",
    "不是新创业公司蹭 AI 热点，而是 20 年低代码积累的自然进化",
    [("技术积累期", ["深耕政企信息化", "沉淀组织、权限、流程、报表等核心能力"]),
     ("通用模块期", ["把重复建设的能力抽象为", "可复用的通用模块与框架"]),
     ("低代码平台期", ["可视化配置替代手工编码", "确立“不生成源代码、JSON 描述 + 引擎执行”路线"]),
     ("智能研发平台期（当前）", ["引入 AI Agent 与 MCP", "从“人写配置”到“人提需求、AI 造应用”"])],
    5, ncol=4)                                                          # 5

slide_cards("01 · 市场与定位", "产品定位：一个平台，聚焦四类政企核心业务",
    "覆盖“管理 + 数据 + 项目 + 生产”四个政企信息化主战场",
    [("政企办公与审批", ["公文、事项、门户、复杂审批流、统一待办，组织权限开箱即用",
                       "典型形态：政务审批系统、协同办公平台、信创改造项目"]),
     ("数据治理", ["数据集成、元数据、数据质量、数据服务",
                 "从数据源到报表大屏，打通数据孤岛"]),
     ("投资与项目管理", ["面向大型投资集团与国资监管机构",
                       "覆盖立项、过程跟踪、投后管理的投资全周期"]),
     ("行业生产运营", ["深入生产一线，而非只做后台管理",
                     "典型形态：生产调度、供销管理、设备维护、呼叫工单"])],
    6, ncol=4,
    note="共同底座：统一组织权限 · 统一工作流引擎 · 统一数据资源 · 信创合规")   # 6

slide_cards("01 · 市场与定位", "产品本质：低代码 + AI Agent + 研发全生命周期管理",
    "AI 负责效率，平台负责安全与稳定，流程负责质量——这条链路是所有优势的来源",
    [("低代码平台", ["把表、页面、接口、流程定义为约束性的、可视化的、可执行的结构化文档",
                   "这是 AI 与业务之间唯一可靠的“共同语言”"]),
     ("AI Agent", ["35 个 MCP 工具直连平台能力",
                  "一句话需求自动产出库 / 页 / 接口 / 流程 / 测试，多任务并行"]),
     ("研发全生命周期管理", ["需求分析（业务本体）→ 标准作业过程（SOP）→ 测试验证发布",
                          "AI 的每一步都在流程之内、留下证据"])],
    7, ncol=3)                                                          # 7

# ---- 二、核心优势 ----
slide_section("02", "核心优势", "一条根本路线，打赢两场对比，再叠两层壁垒")   # 8

slide_table("02 · 核心优势", "根本路线：不生成源代码——对低代码平台的代际差异",
    "别家的 AI 在“写代码”，我们的 AI 在“填受约束的、可执行的描述”",
    ["维度", "常见低代码平台", "乐扣"],
    [("技术路线", "模型驱动，生成或扩展源代码", "不生成代码，只产出 JSON 描述，引擎沙盒解释执行"),
     ("安全风险", "生成的代码可能带漏洞，需额外沙箱防护", "无代码注入风险，天然契合等保审计与高安全场景"),
     ("资产可管理性", "代码与配置混杂，版本难追溯", "描述文件可审查、可 diff、可 Git 管理，审计天然完备"),
     ("AI 整合深度", "AI 多为单点辅助（组件推荐、表单生成）", "AI 贯穿需求 → 设计 → 开发 → 测试 → 发布全生命周期"),
     ("AI 写入治理", "AI 改了什么难以控制", "五步受控：意图声明 → 变更预览 → 安全提交 → 回刷 → 验证"),
     ("信创适配", "部分适配，依赖生态", "原生适配 14 种数据库 + 国密算子，一次设计跨库 DDL")],
    [2.4, 4.4, 5.1], 9, font_size=11)                                   # 9

slide_table("02 · 核心优势", "同一条路线，对编程 Agent 是维度优势",
    "Claude Code / Codex 很强，但它们交付的是代码；乐扣交付的是受约束的业务文档",
    ["维度", "通用编程 Agent", "乐扣"],
    [("产物形态", "自由生成的源代码", "约束性结构化文档，格式受平台契约约束"),
     ("可审查性", "代码审查靠资深工程师逐行读", "可视化画布（页面 / ER / 接口 DAG / 流程图），业务人员也看得懂"),
     ("可执行性", "需搭建工程、解决依赖、部署", "平台运行时直接执行，生成即运行"),
     ("安全边界", "AI 可写任意代码，风险无上限", "沙盒执行 + 80 个受约束算子 + 权限三层管控，发布必须人工确认"),
     ("可持续性", "每次生成风格漂移，维护成本递增", "元数据驱动，AI 改、人改双向同步，资产持续复用")],
    [2.4, 4.4, 5.1], 10,
    note="编程 Agent 让“会写代码的人”更快；乐扣让“懂业务的人”也能安全地交付系统",
    font_size=11)                                                       # 10

slide_bullets("02 · 核心优势", "壁垒一：领域知识与本体论需求分析",
    "同一个“请假审批”需求，通用 AI 从零猜，乐扣基于本体 + 领域知识一次到位",
    [("20 年政企沉淀", "组织、权限、流程、报表、公文等核心能力已产品化为平台底座，不是每个项目重新发明。"),
     ("真实行业验证", "政务审批、国资投资管理、水务生产运营等多个行业的大型客户系统长期在运。"),
     ("领域需求分析方法（业务本体）", "把业务对象及其关系、动作、生命周期建模为机器可校验的语义，需求不再是自然语言的歧义。"),
     ("对标 Palantir Foundry", "本体驱动是国际顶级数据平台的共同方向，乐扣把它落到政企低代码场景。")],
    11)                                                                 # 11

slide_bullets("02 · 核心优势", "壁垒二：标准作业过程，让 AI 按规范干活",
    "统一 AI + 低代码的研发流程，质量不再依赖个人经验",
    [("过程即代码（process-as-code）", "阶段、准入门槛、AI 技能绑定全部定义为可执行、可验证、可裁剪的结构化过程。"),
     ("内置典型过程模板", "原型驱动、业务模型驱动、数据集成与治理、迭代增强、自由探索，项目创建即选用。"),
     ("AI 教练式引导", "Agent 按当前阶段提示“该做什么、怎么做最好、有什么风险”。"),
     ("三级门禁，人在环收口", "建议 / 提醒 / 阻断分级，最终决定权始终在人。"),
     ("组织级资产沉淀", "过程数据持续回流，沉淀为企业的最佳实践库。")],
    12)                                                                 # 12

# ---- 三、平台能力 ----
slide_section("03", "平台能力", "优势落地为事实：已交付、可演示")       # 13

slide_cards("03 · 平台能力", "低代码四大设计器：库、页、接口、流程全部可视化",
    "以下能力均已交付、可演示",
    [("数据库设计", ["可视化 ER 建模 + 存量库逆向工程",
                   "一次设计适配 14 种数据库（含达梦、人大金仓、神通、GBase）"]),
     ("页面设计", ["200+ 组件物料，PC / 移动双端",
                  "低代码 JSON 与 React 代码双模式，可自由切换"]),
     ("逻辑引擎", ["80 个开箱即用业务算子，五大类全覆盖",
                  "DAG 可视化编排，脚本沙盒执行 + 事务保护 + 节点重试"]),
     ("工作流引擎", ["11 类节点，分支 / 并行 / 多实例 / 会签全覆盖",
                   "9 个流程算子嵌进任意页面，6 种统一待办汇成一个待办中心"])],
    14)                                                                 # 14

slide_cards("03 · 平台能力", "AI 研发引擎：一句话从需求到系统",
    "双 Agent 引擎，开发态与运行态同时提效",
    [("开发态 Agent", ["编辑器内读工程元数据，自动生成页面 / 接口 / 数据库 / 菜单",
                     "多任务并行分解，单会话数十轮工具调用"]),
     ("运行态 Agent", ["IM 智能助手按用户权限调用业务能力",
                     "动态生成一次性表单页面，业务人员直接用"]),
     ("权限三层管控", ["只读默认放行 → 草稿预览 → 发布必须人工确认",
                     "破坏性操作显式告警，人始终在环"]),
     ("内置知识库即上下文", ["项目规范、API 文档、ER 图、数据字典自动喂给 AI",
                          "生成结果贴合本项目规范，而不是通用模板"])],
    15)                                                                 # 15

slide_bullets("03 · 平台能力", "验证与发布：质量关口内建在平台里",
    "草稿 → 校验 → 提交，三步安全发布",
    [("静态校验", "接口五类检查、页面规范校验，保存即拦截。"),
     ("测试中心", "用例沙盒执行不污染真实环境；AI 辅助编写并运行测试用例。"),
     ("安全发布", "三步发布流程，失败自动回滚，发布操作必须人工确认。"),
     ("Git 版本管理", "低代码资产文件化接入 Git，变更可追溯、可回滚、可协作。")],
    16)                                                                 # 16

slide_cards("03 · 平台能力", "信创与安全：政企合规的底线能力",
    "全栈国产化，等保合规",
    [("全栈信创适配", ["国产操作系统 / 中间件 / 数据库",
                     "跨库 DDL 适配 14 种数据库，平滑迁移存量系统"]),
     ("国密与脱敏", ["SM2 / SM4 加解密、数字签名算子内置",
                   "身份证 / 手机号 / 金额等字段级脱敏规则"]),
     ("细粒度权限", ["角色 + 数据范围双重控制",
                   "字段级四态：隐藏 / 只读 / 只创建 / 读写"]),
     ("完整审计", ["接口调用全链路日志",
                  "每个节点执行明细可追溯、可审计"])],
    17)                                                                 # 17

slide_cards("03 · 平台能力", "能力演进：从“好用的平台”到“会思考的平台”",
    "已交付 / 在建 / 规划",
    [("近期（在建）· 业务本体层", ["需求建模、语义校验、跨工件影响分析",
                              "本体驱动生成页面 / API / 流程草稿"]),
     ("近期（在建）· 标准作业过程", ["过程定义库 + 门禁验证 + AI 阶段引导",
                                "配套组织级最佳实践库"]),
     ("中期 · 知识与过程飞轮", ["运行审计与漂移反馈回流本体治理",
                          "过程数据持续沉淀为组织知识资产"])],
    18, ncol=3,
    note="对投资者：项目越多，领域知识与过程资产越厚——壁垒随使用增长")   # 18

# ---- 四、落地与价值 ----
slide_section("04", "落地与价值", "四大业务的典型打法，与定位一一呼应")   # 19

slide_bullets("04 · 落地与价值", "政企办公与审批：从政务大厅到日常协同，一个底座全部承接",
    "典型实践：省级政务审批系统国产化改造——业务不停、数据不丢、流程不断",
    [("开箱即用", "组织权限、公文流转、门户页面齐备，复杂审批（会签、多实例、回退）全覆盖。"),
     ("统一待办", "跨应用统一待办中心，前台提交、后台审批同一条链。"),
     ("AI 加速", "存量 Word / Excel 设计文档直接读入，成为开发输入。"),
     ("双端运行", "一套设计，PC 与移动端同时运行。")],
    20)                                                                 # 20

slide_bullets("04 · 落地与价值", "投资与项目管理：投资全周期，可视、可控、可审计",
    "典型实践：大型投资集团与省级国资监管机构的投资管理系统，承载核心业务长期运行",
    [("全周期建模", "项目立项、过程跟踪、投后管理全流程数字化。"),
     ("审批与报表一体", "流程审批与数据报表天然同源，口径一致。"),
     ("进度可视", "投资项目“看得见进度、追得到过程、审得清责任”。"),
     ("快速适配", "新的管理制度与报表口径，低代码调整而非重新开发。")],
    21)                                                                 # 21

slide_bullets("04 · 落地与价值", "行业生产运营：深入生产一线，不止于后台管理",
    "典型实践：水务集团——水厂生产、自来水供销、供水设备维护、呼叫工单多业态系统统一在一个平台",
    [("多业态统一承载", "生产调度、供销管理、设备资产维护、呼叫中心（工单系统）。"),
     ("组合能力", "低代码 + 工作流 + 数据集成，行业系统建设从“项目制”变为“平台制”。"),
     ("持续扩展", "一个平台承载集团多业态业务，新增业务系统不再另起炉灶。"),
     ("一线可用", "移动端 + 工单流转，生产一线人员直接使用。")],
    22)                                                                 # 22

slide_bullets("04 · 落地与价值", "数据治理：从数据源到报表大屏自动成型",
    "打通数据孤岛，让沉睡的数据快速产生洞察",
    [("平台内置", "数据集成调度、元数据管理、数据质量规则开箱即用。"),
     ("自动成型", "基于数据来源目录自动生成数据集成方案。"),
     ("洞察直达", "自动生成数据分析报表与可视化大屏。"),
     ("口径一致", "统一数据字典与校验规则，全局口径一致、可审计。")],
    23)                                                                 # 23

slide_table("04 · 落地与价值", "核心数字总览", "用数字说话",
    ["能力维度", "关键数字"],
    [("业务算子（受约束逻辑组件）", "80 个，5 大分类"),
     ("MCP 智能工具", "35 个，8 大类"),
     ("页面组件物料", "200+ 个，PC / 移动双端"),
     ("数据库适配", "14 种（含达梦 / 人大金仓 / 神通 / GBase）"),
     ("工作流节点", "11 类，复杂审批全覆盖"),
     ("安全合规", "国密 SM2/SM4 + 数据脱敏 + 全链路审计"),
     ("研发模式", "一句话需求 → 库 / 页 / 接口 / 流程 / 测试 自动生成"),
     ("演进方向", "业务本体 + 标准作业过程（在建）"),
     ("已验证行业", "政务、国资投资、水务等多个行业大型客户系统在运")],
    [4.2, 7.7], 24, font_size=11.5)                                     # 24

slide_closing()  # 25

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "乐扣宣传260902.pptx")
prs.save(out)
print("saved:", out, "slides:", len(prs.slides._sldIdLst))
