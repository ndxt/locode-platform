import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { TABLE_STRUCTS } from '../data/mockData';
import { studioStore } from '../store';

const STEP_TITLES = ['范围选择', '预览与精炼', '确认入草稿'];

const CANDIDATES: Array<[string, string, string]> = [
  ['客户 Customer', '规则', '主表 f_customer · 键 CUSTOMER_NO · 4 属性'],
  ['订单 Order', '规则', '主表 f_order · 键 ORDER_NO · 6 属性 · 状态字段识别为生命周期候选'],
  ['订单明细 OrderItem', 'LLM', '主表 f_order_item · 假设：从订单拆分明细行（置信度 0.86）'],
  ['审批申请 Approval', 'LLM', '主表 f_approval · 假设：与订单 1:1 关联，承载审批状态机（置信度 0.78）'],
  ['提交订单 submitOrder', 'LLM', '候选 ActionType · 绑定 opt_submit_order · 风险初判 reversible-write'],
  ['客户等级 DiscountTier', '宽表拆分', '从 f_customer 宽表提取 · 假设：等级/折扣独立成对象（置信度 0.64，低置信度需逐项确认）'],
];

const CONFIRM_ITEMS: Array<[string, boolean]> = [
  ['订单明细 OrderItem（置信度 0.86）', true],
  ['审批申请 Approval（置信度 0.78）', true],
  ['客户等级 DiscountTier（置信度 0.64，暂不采纳）', false],
];

/** 逆向建模三步向导：范围选择 → 预览与精炼 → 确认入草稿（参照 PolarDB ONTOLOGY，方案 §15.1）。 */
export function ReverseModelingWizard() {
  const [step, setStep] = useState(1);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const close = () => studioStore.set({ wizardOpen: false });

  return (
    <div className="ont-modal-mask">
      <div className="ont-modal">
        <div className="ont-modal-head">
          逆向建模 · 从库表生成本体草稿
          <button className="x" onClick={close}>✕</button>
        </div>
        <div className="ont-steps">
          {STEP_TITLES.map((title, index) => {
            const no = index + 1;
            return (
              <div
                key={title}
                className={`ont-step${step === no ? ' active' : ''}${step > no ? ' done' : ''}`}
              >
                {no} · {title}
              </div>
            );
          })}
        </div>
        <div className="ont-step-body">
          {step === 1 && (
            <>
              <div className="ont-form-row">
                <label>建模范围（模块）</label>
                <select className="ont-select" defaultValue="module_order">
                  <option value="module_order">订单中心模块（module_order）</option>
                </select>
              </div>
              <div className="ont-form-row">
                <label>表清单（来自 f_meta_table / f_meta_column 元数据，可展开查看表结构、勾选建模范围）</label>
                <div className="ont-check-list">
                  {TABLE_STRUCTS.map((t) => (
                    <div key={t.table}>
                      <label>
                        <input type="checkbox" defaultChecked={t.included} />
                        <span
                          className="ont-table-toggle"
                          onClick={(e) => {
                            e.preventDefault();
                            setExpanded({ ...expanded, [t.table]: !expanded[t.table] });
                          }}
                        >
                          {expanded[t.table] ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </span>
                        <span className="ont-mono">{t.table}</span> {t.comment}
                        <span className="ont-badge verified">键 {t.primaryKey}</span>
                        <span className="ont-col-count">{t.columns.length} 列</span>
                      </label>
                      {expanded[t.table] && (
                        <div className="ont-col-list">
                          {t.columns.map(([name, type, comment]) => (
                            <div key={name} className="ont-col-row">
                              <span className="ont-mono">{name}</span>
                              <span className="ont-col-type">{type}</span>
                              <span className="ont-col-comment">{comment}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <div className="ont-form-row">
                <label>业务背景（默认引用模块需求文档，帮助 LLM 理解表结构含义）</label>
                <textarea
                  className="ont-textarea"
                  rows={3}
                  defaultValue="订单中心负责客户下单、订单审批与履约跟踪。订单金额超过 1 万元需要审批经理审批；客户等级影响折扣。"
                />
              </div>
              <div className="ont-form-row">
                <label>建模方式</label>
                <div className="ont-radio-row">
                  <label>
                    <input type="radio" name="mode" /> 快速建模（规则映射，每表一对象）
                  </label>
                  <label>
                    <input type="radio" name="mode" defaultChecked /> LLM 建模（推荐，语义补齐）
                  </label>
                </div>
              </div>
              <div className="ont-form-row">
                <div className="ont-check-list">
                  <label>
                    <input type="checkbox" defaultChecked /> 生成候选动作类型（ActionType）
                  </label>
                  <label>
                    <input type="checkbox" defaultChecked /> 宽表实体提取（按字段语义拆分独立对象）
                  </label>
                  <label>
                    <input type="checkbox" defaultChecked /> 引用已发布 DDE API 生成查询/命令动作候选
                  </label>
                </div>
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <div className="ont-compile-bar">
                <strong>编译检查</strong>
                <span>
                  <span className="ont-dot err" />1 错误
                </span>
                <span>
                  <span className="ont-dot warn" />2 警告
                </span>
                <span style={{ color: 'var(--ont-muted)', fontSize: 12 }}>
                  类型名唯一 · 对象键存在 · Link 引用有效
                </span>
                <button className="ont-fix-btn">自动修复</button>
              </div>
              <div className="ont-cand-grid">
                {CANDIDATES.map(([title, badge, desc]) => (
                  <div className="ont-cand" key={title}>
                    <div className="t">
                      {title} <span className="ont-badge inferred">{badge}</span>
                    </div>
                    <div className="d">{desc}</div>
                  </div>
                ))}
              </div>
              <p className="ont-hint">
                候选全部标注 inferred / 规则，附假设与置信度；规则结果（主键、关系列、API 契约）优先，LLM
                只补语义缺口；低置信度候选不进入 AI 上下文。
              </p>
            </>
          )}
          {step === 3 && (
            <>
              <div className="ont-form-row">
                <label>写入位置（设计文档表 F_APPLICATION_DOCUMENT）</label>
                <div className="ont-code-block">{`modules/module_order/documents/
  ontology.json            顶层定义：scope / groups 清单 / 共享值类型 / 策略
  ontology.{docId}.json    分组文档：核心交易（trading）
  ontology.{docId}.json    分组文档：基础数据（master）
DOC_TYPE = ontology · DOC_NAME = groupId · 草稿
校验与发布时合并全部 ontology 文档；Git 版本仓库按组出 diff`}</div>
              </div>
              <div className="ont-form-row">
                <label>确认清单（inferred 候选必须逐项确认后才生效）</label>
                <div className="ont-check-list">
                  {CONFIRM_ITEMS.map(([label, checked]) => (
                    <label key={label}>
                      <input type="checkbox" defaultChecked={checked} /> {label}
                    </label>
                  ))}
                </div>
              </div>
              <p className="ont-hint">
                确认后写入草稿，本体状态为 draft；经校验、评审后发布，运行时只使用已发布版本。库表结构后续变更由漂移检测生成增量更新建议，无需重走向导。
              </p>
            </>
          )}
        </div>
        <div className="ont-modal-foot">
          <button className="ont-ghost-btn" onClick={close}>取消</button>
          {step > 1 && (
            <button className="ont-ghost-btn" onClick={() => setStep(step - 1)}>
              上一步
            </button>
          )}
          <button
            className="ont-primary-btn"
            style={{ padding: '7px 16px' }}
            onClick={() => (step === 3 ? close() : setStep(step + 1))}
          >
            {step === 1 ? '下一步：开始分析' : step === 2 ? '下一步：确认入草稿' : '完成并写入草稿'}
          </button>
        </div>
      </div>
    </div>
  );
}
