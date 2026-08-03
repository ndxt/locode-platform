# -*- coding: utf-8 -*-
"""根据 ppt-outline.md 生成 shenbiIDE.pptx。"""
import os
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn

# ---- 主题配色 ----
INK   = RGBColor(0x1A, 0x1F, 0x36)   # 深墨蓝（主文字/深底）
BRAND = RGBColor(0x2B, 0x5C, 0xE6)   # 品牌蓝
ACCENT= RGBColor(0x18, 0xB8, 0xA6)   # 青绿点缀
GOLD  = RGBColor(0xF2, 0xA6, 0x2E)   # 暖金
GREY  = RGBColor(0x5B, 0x61, 0x72)   # 次要文字
LIGHT = RGBColor(0xF4, 0xF6, 0xFB)   # 浅底
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
CARD  = RGBColor(0xEE, 0xF2, 0xFC)   # 卡片底

FONT = "Microsoft YaHei"

prs = Presentation()
prs.slide_width  = Inches(13.333)
prs.slide_height = Inches(7.5)
SW, SH = prs.slide_width, prs.slide_height
BLANK = prs.slide_layouts[6]


def _set_font(run, size, color, bold=False, name=FONT):
    run.font.size = Pt(size)
    run.font.color.rgb = color
    run.font.bold = bold
    run.font.name = name
    # 中文字体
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
    para(tf, "先腾神笔智能集成研发平台  ShenBi AI IDE", 9, GREY, first=True)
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
    # 斜切装饰块
    rect(s, Inches(8.6), 0, Inches(4.8), SH, fill=BRAND, shape=MSO_SHAPE.PARALLELOGRAM)
    rect(s, Inches(10.8), 0, Inches(3.0), SH, fill=ACCENT, shape=MSO_SHAPE.PARALLELOGRAM)
    tf = textbox(s, Inches(0.9), Inches(2.0), Inches(8.2), Inches(3.0))
    para(tf, "AI 原生 · 信创合规 · 低代码", 15, ACCENT, bold=True, first=True, space_after=14)
    para(tf, "先腾神笔", 54, WHITE, bold=True, space_after=2)
    para(tf, "智能集成研发平台", 40, WHITE, bold=True, space_after=14)
    para(tf, "ShenBi AI IDE", 20, RGBColor(0xB9,0xC6,0xF0), space_after=22)
    para(tf, "把“写代码”交给 AI，把“做决策”留给人", 18, WHITE, space_after=4)
    para(tf, "设计即应用 · 一句话生成可运行的业务系统", 14, RGBColor(0xB9,0xC6,0xF0))
    # 标签
    tags = ["信创合规", "AI 原生", "低代码"]
    x = Inches(0.9)
    for t in tags:
        chip = rect(s, x, Inches(5.7), Inches(1.7), Inches(0.5), fill=None, line=ACCENT,
                    shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        ctf = chip.text_frame; ctf.word_wrap = True
        ctf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = ctf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
        r = p.add_run(); r.text = t; _set_font(r, 13, WHITE, bold=True)
        x += Inches(1.9)


# ---------- 2. 目录 ----------
def slide_toc():
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=WHITE)
    rect(s, 0, 0, Inches(4.3), SH, fill=INK)
    tf = textbox(s, Inches(0.6), Inches(2.6), Inches(3.4), Inches(2))
    para(tf, "目录", 40, WHITE, bold=True, first=True, space_after=6)
    para(tf, "CONTENTS", 14, ACCENT, bold=True)
    items = [
        ("01", "我们是谁", "公司与发展历程"),
        ("02", "为什么选择神笔", "安全 · 稳定 · 智能 · 高效"),
        ("03", "平台能做什么", "五大功能模块"),
        ("04", "AI 如何加速研发", "智能研发引擎"),
        ("05", "统一的运行底座", "租户与资源"),
        ("06", "典型应用场景", "快速研发 · 重构 · 集成"),
        ("07", "核心能力数字总览", "用数字说话"),
    ]
    y = Inches(0.75)
    for num, t, d in items:
        ntf = textbox(s, Inches(4.8), y, Inches(1.1), Inches(0.8), anchor=MSO_ANCHOR.MIDDLE)
        para(ntf, num, 26, BRAND, bold=True, first=True)
        ttf = textbox(s, Inches(5.9), y, Inches(6.9), Inches(0.8), anchor=MSO_ANCHOR.MIDDLE)
        para(ttf, t, 18, INK, bold=True, first=True, space_after=1)
        para(ttf, d, 11, GREY)
        y += Inches(0.82)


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
    para(tf3, subtitle, 16, RGBColor(0xB9,0xC6,0xF0), first=True)
    return s


# ---------- 通用：两列卡片内容页 ----------
def slide_cards(kicker, title, headline, cards, idx, ncol=2):
    """cards: list of (卡片标题, [要点...])"""
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=WHITE)
    content_header(s, kicker, title)
    if headline:
        htf = textbox(s, Inches(0.78), Inches(1.68), Inches(11.9), Inches(0.5))
        para(htf, headline, 15, BRAND, bold=True, first=True)
    top = Inches(2.25)
    gap = Inches(0.3)
    total_w = Inches(11.9)
    cw = Emu(int((total_w - gap*(ncol-1)) / ncol))
    nrow = (len(cards) + ncol - 1) // ncol
    avail_h = Inches(4.55)
    ch = Emu(int((avail_h - gap*(nrow-1)) / nrow))
    for i, (ct, pts) in enumerate(cards):
        r, c = divmod(i, ncol)
        x = Emu(int(Inches(0.78) + c*(cw+gap)))
        y = Emu(int(top + r*(ch+gap)))
        rect(s, x, y, cw, ch, fill=LIGHT)
        rect(s, x, y, Inches(0.1), ch, fill=ACCENT)
        tf = textbox(s, Emu(int(x+Inches(0.32))), Emu(int(y+Inches(0.22))),
                     Emu(int(cw-Inches(0.55))), Emu(int(ch-Inches(0.4))))
        para(tf, ct, 16, INK, bold=True, first=True, space_after=6)
        for pt in pts:
            p = para(tf, pt, 11.5, GREY, space_after=4)
            p.line_spacing = 1.05
    footer(s, idx)
    return s


# ---------- 通用：单列要点页 ----------
def slide_bullets(kicker, title, headline, bullets, idx):
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=WHITE)
    content_header(s, kicker, title)
    if headline:
        htf = textbox(s, Inches(0.78), Inches(1.68), Inches(11.9), Inches(0.5))
        para(htf, headline, 15, BRAND, bold=True, first=True)
    tf = textbox(s, Inches(0.9), Inches(2.35), Inches(11.6), Inches(4.4))
    first = True
    for b in bullets:
        lead, rest = b
        p = para(tf, "", 14, INK, first=first, space_after=9)
        first = False
        r1 = p.add_run(); r1.text = "▪ " + lead
        _set_font(r1, 15, INK, bold=True)
        if rest:
            r2 = p.add_run(); r2.text = "  " + rest
            _set_font(r2, 13, GREY)
        p.line_spacing = 1.1
    footer(s, idx)
    return s


# ---------- 数字总览表格页 ----------
def slide_numbers(idx):
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=WHITE)
    content_header(s, "07 · 核心能力数字总览", "用数字说话")
    data = [
        ("业务算子（逻辑组件）", "80 个，5 大分类全覆盖"),
        ("MCP 智能工具", "35 个，8 大类"),
        ("页面组件物料", "100+ 个，8 大分类"),
        ("低代码设计域", "页面 / 接口 / 流程 / 数据库 / 菜单 / 移动端"),
        ("工作流节点类型", "7 大类，覆盖复杂业务流程"),
        ("数据源接入", "SQL / Elasticsearch / Redis / HTTP 等多类"),
        ("安全合规", "国密 SM2/SM4 + 数据脱敏 + 全链路日志"),
        ("研发模式", "一句话需求 → 库 / 页 / 接口 / 流程 自动生成"),
    ]
    rows, cols = len(data)+1, 2
    left, top = Inches(0.78), Inches(1.95)
    width, height = Inches(11.9), Inches(4.5)
    gt = s.shapes.add_table(rows, cols, left, top, width, height).table
    gt.columns[0].width = Inches(4.2)
    gt.columns[1].width = Inches(7.7)
    # 表头
    hdr = ["能力维度", "关键数字"]
    for c in range(cols):
        cell = gt.cell(0, c)
        cell.fill.solid(); cell.fill.fore_color.rgb = BRAND
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = cell.text_frame.paragraphs[0]; p.alignment = PP_ALIGN.LEFT
        r = p.add_run(); r.text = hdr[c]; _set_font(r, 15, WHITE, bold=True)
        cell.margin_left = Inches(0.2)
    for ri, (k, v) in enumerate(data, start=1):
        bg = LIGHT if ri % 2 else WHITE
        for ci, val in enumerate((k, v)):
            cell = gt.cell(ri, ci)
            cell.fill.solid(); cell.fill.fore_color.rgb = bg
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_left = Inches(0.2); cell.margin_top = Inches(0.04)
            cell.margin_bottom = Inches(0.04)
            p = cell.text_frame.paragraphs[0]; p.alignment = PP_ALIGN.LEFT
            r = p.add_run(); r.text = val
            _set_font(r, 12.5, INK if ci == 0 else GREY, bold=(ci == 0))
    footer(s, idx)
    return s


# ---------- 结尾页 ----------
def slide_closing():
    s = add_slide()
    rect(s, 0, 0, SW, SH, fill=INK)
    rect(s, Inches(0.9), Inches(3.5), Inches(2.2), Inches(0.12), fill=ACCENT)
    tf = textbox(s, Inches(0.9), Inches(2.5), Inches(11.5), Inches(2.0))
    para(tf, "设计即应用，把创造力还给业务", 34, WHITE, bold=True, first=True, space_after=14)
    para(tf, "先腾神笔智能集成研发平台  ShenBi AI IDE", 18, RGBColor(0xB9,0xC6,0xF0))
    tf2 = textbox(s, Inches(0.9), Inches(4.9), Inches(11.5), Inches(1.0))
    para(tf2, "欢迎垂询与试用 · 联系方式 / 二维码", 13, GREY, first=True)


# ================= 组装 =================
slide_cover()                                                   # 1
slide_toc()                                                     # 2

# 公司历程
slide_bullets("01 · 公司简介与发展历程", "20 年技术积累，四级跃迁",
    "技术积累 → 通用模块 → 低代码平台 → 智能 IDE",
    [("技术积累期", "深耕政企信息化，沉淀组织、权限、流程、报表等核心能力。"),
     ("通用模块期", "把重复建设的能力抽象为可复用的通用模块与框架。"),
     ("低代码平台期", "可视化配置替代手工编码，建立元数据驱动的开发范式。"),
     ("智能 IDE 期（当前）", "引入 AI Agent 与 MCP，从“人写配置”进化到“人提需求、AI 造应用”。")],
    3)                                                          # 3

# 产品特点章节
slide_section("02", "为什么选择神笔", "安全 · 稳定 · 智能 · 高效")   # 4
slide_cards("02 · 产品特点", "安全（信创）", "全栈国产化，等保合规",
    [("全栈信创适配", ["国产操作系统、中间件、数据库", "国密算法体系全栈支持"]),
     ("国密与脱敏", ["算子内置 SM2 / SM4 加解密与验签", "身份证/手机号/金额等多种脱敏规则"]),
     ("细粒度权限", ["角色 + 数据范围双重控制", "字段级四态：隐藏/只读/只创建/读写"]),
     ("完整审计日志", ["接口调用全链路日志 CallApiLog", "节点执行明细可追溯、可审计"])],
    5)                                                          # 5
slide_cards("02 · 产品特点", "稳定", "沙盒运行 + 双引擎，金融级可靠",
    [("沙盒运行环境", ["JS / Python(Jython) 受控执行", "隔离系统资源，安全可控"]),
     ("可靠的算子", ["80 个开箱即用业务算子", "标准接口约束 + 测试保障"]),
     ("成熟的规则/流程引擎", ["表达式驱动的分支/循环/依赖", "事务自动提交 / 回滚"]),
     ("节点级容错", ["失败重试：指数退避 + 抖动", "仅重试网络瞬时异常，业务错误即报"])],
    6)                                                          # 6
slide_cards("02 · 产品特点", "智能", "开发态 + 运行态，双 Agent 引擎",
    [("开发环境（研发提效）", ["多任务 AI Agent 并行推进", "35 个 MCP 工具覆盖全流程",
                        "一句话生成库/页/接口/流程"]),
     ("运行环境（业务提效）", ["内置知识库自动成为 AI 上下文", "IM 个人助理与群聊助手",
                        "按权限调用业务、动态生成表单"])],
    7)                                                          # 7
slide_cards("02 · 产品特点", "高效", "盘活存量，并行产出，所见即所得",
    [("充分利用现有资源", ["读取现有设计文档", "逆向现有数据库表结构", "一键复用而非重建"]),
     ("多任务并行执行", ["Agent 分解任务并行推进", "流程支持并行分支 / 多实例"]),
     ("可视化 + 双向修改", ["生成结果可视化呈现", "AI 局部调整 + 人工精修", "草稿→校验→发布三步安全提交"])],
    8, ncol=3)                                                  # 8

# 功能模块章节
slide_section("03", "平台能做什么", "五大功能模块")                # 9
slide_bullets("03 · 功能模块", "数据库表结构", "可视化 ER 设计 + 元数据驱动 + 一库多适配",
    [("可视化 ER 设计器", "拖拽建表、连线建关系（1:N / N:N），表与关系一目了然。"),
     ("元数据驱动", "类型/长度/精度/访问控制/脱敏/校验/自动生成规则均可配置。"),
     ("统一数据规范", "数据字典（树形、多语言）+ 校验规则库，全局复用、口径一致。"),
     ("跨库 DDL 生成", "一次设计，自动生成适配国产及主流数据库的建表语句。"),
     ("逆向工程", "一键同步现有物理表，幂等生成元数据，盘活存量数据资产。")],
    10)                                                         # 10
slide_bullets("03 · 功能模块", "页面设计", "双模式设计，100+ 组件物料",
    [("可视化拖拽", "组件拖入画布即所见即所得，实时预览。"),
     ("丰富物料", "100+ 内置组件，覆盖数据展示/录入/图表/反馈/布局/导航/通用 8 大类。"),
     ("双设计模式", "低代码 JSON DSL 快速搭建 + React 代码页复杂定制，自由切换。"),
     ("多形态页面", "Web 页面、移动端适配页、AI 生成的一次性页面。"),
     ("UI 与逻辑分离", "页面结构与 state/参数/方法/生命周期分离管理，清晰可维护。")],
    11)                                                         # 11
slide_cards("03 · 功能模块", "逻辑引擎", "80+ 算子，全面覆盖政企业务场景",
    [("数据操作 · 11", ["SQL / ES / Redis / HTTP", "多数据源统一接入"]),
     ("逻辑处理 · 23", ["映射/筛选/统计/集合运算", "树形/脱敏/加解密/脚本"]),
     ("文件处理 · 22", ["Excel / CSV / PDF / 报表", "二维码/图表/FTP/压缩"]),
     ("系统操作 · 15", ["机构/用户/角色管理", "字典/通知/日志/序列号"]),
     ("工作流 · 9", ["创建/提交/派发流程", "待办查询/任务管理"]),
     ("动态注册 + 沙盒", ["实现接口即可无侵入扩展", "DAG 可视化编排，安全稳定"])],
    12, ncol=3)                                                 # 12
slide_bullets("03 · 功能模块", "工作流引擎", "成熟稳定，复杂流程 + 统一待办",
    [("7 大类节点体系", "开始/人工/自动/同步/路由/子流程/结束，覆盖全场景。"),
     ("复杂流程支持", "条件分支、并行、多实例、子流程、会签、回退、超时预警。"),
     ("智能任务分配", "角色表达式/权限公式动态计算办理人，支持委派与代理链。"),
     ("跨应用统一待办", "统一待办模型 + 多维度查询，实现“一个待办中心”。"),
     ("与逻辑引擎联动", "9 个工作流算子，可将流程能力嵌入任意接口与页面。")],
    13)                                                         # 13
slide_bullets("03 · 功能模块", "生命周期", "设计 → 验证 → 发布，Git 版本管理",
    [("设计", "可视化设计数据库、页面、接口、流程，AI 辅助生成。"),
     ("验证", "静态规范校验 + 自动生成并执行测试用例（API / 页面）。"),
     ("发布", "草稿 → 校验 → 提交三步安全发布，失败自动回滚。"),
     ("版本管理", "基于 Git 的版本控制，变更可追溯、可回滚、可协作。")],
    14)                                                         # 14

# 智能研发引擎章节
slide_section("04", "AI 如何加速研发", "智能研发引擎")             # 15
slide_bullets("04 · 智能研发引擎", "AI Agent 与 MCP：一句话造应用",
    "从“人写配置”到“人提需求、AI 造应用”",
    [("双 Agent 引擎", "开发态 Agent 造页面/接口/库/菜单；运行态 Agent 按权限动态生成表单。"),
     ("35 个 MCP 工具", "8 大类协同：数据库/文件/测试/菜单/工作流/制品/接口执行/上下文。"),
     ("生成闭环", "需求 → 读库上下文 → 生成表结构 → 预览跨库 DDL → 生成页面 → 发布运行。"),
     ("多任务并行", "Agent 分解任务并行推进，单会话数十轮工具调用，胜任大型生成任务。")],
    16)                                                         # 16
slide_cards("04 · 智能研发引擎", "安全可控的 AI 协作", "权限三层，人始终在环",
    [("权限三层金字塔", ["只读：读元数据/数据/文件，默认放行", "草稿：暂存/校验/差异对比，展示预览",
                    "发布：提交/建表/迁移，二次确认 + 破坏性告警"]),
     ("知识库即上下文 · 人机协同", ["项目规范/API 文档/ER/字典自动喂给 AI",
                        "生成结果贴合本项目规范", "AI 生成 + 人工精修，主动权在开发者"])],
    17)                                                         # 17

# 运行环境章节
slide_section("05", "统一的运行底座", "租户与资源")                # 18
slide_cards("05 · 统一运行环境", "租户环境 与 资源配置",
    "多租户隔离，统一组织、权限、资源与规则",
    [("统一组织架构", ["多层级机构/用户/工作组统一建模", "跨应用共享"]),
     ("统一权限管理", ["角色 + 数据范围 + 字段级控制", "一处配置、全局生效"]),
     ("多租户隔离", ["租户级数据隔离（topUnit）", "一套平台承载多组织安全运行"]),
     ("统一资源配置", ["数据库/文件/消息通道集中配置", "按需授权"]),
     ("统一数据规范", ["数据字典支持树形与多语言", "业务口径全局一致"]),
     ("统一业务规则", ["校验规则、角色公式集中维护", "规则复用、变更可控"])],
    19, ncol=3)                                                 # 19

# 典型场景章节
slide_section("06", "典型应用场景", "快速研发 · 系统重构 · 数据集成") # 20
slide_cards("06 · 典型应用场景", "三大典型场景",
    "从设计到运行，AI 一站式打通",
    [("快速研发", ["设计文案 → 自动生成库/页/接口/流程", "自动测试验证后一键上线",
                "周级工作压缩到小时级"]),
     ("旧系统重构", ["输入现有源代码 + 数据库表结构", "逆向解析、复用既有资产智能重构",
                "不推倒重来，保护既有投资"]),
     ("数据集成", ["基于数据来源目录生成集成方案", "自动生成分析报表与可视化大屏",
                "打通数据孤岛，快速产生洞察"])],
    21, ncol=3)                                                 # 21

slide_numbers(22)                                               # 22
slide_closing()                                                 # 23

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shenbiIDE.pptx")
prs.save(out)
print("saved:", out, "slides:", len(prs.slides._sldIdLst))

