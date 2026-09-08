import React from 'react';
import { studioStore } from '../store';

interface ReqSection {
  title: string;
  text: string;
  chips: Array<{ label: string; objectId?: string }>;
  generatable?: boolean;
}

const REQ_SECTIONS: ReqSection[] = [
  {
    title: '1 · 背景',
    text: '订单中心负责客户下单、订单审批与履约跟踪，替代现有 Excel 登记方式，支持销售、客服与审批经理三类角色协同。',
    chips: [],
  },
  {
    title: '2 · 客户管理',
    text: '客户分普通、银卡、金卡三个等级，等级影响折扣。客户信息含名称、联系电话（隐私字段，需脱敏展示）。',
    chips: [{ label: '客户 Customer', objectId: 'customer' }, { label: '等级 DiscountTier（候选）' }],
    generatable: true,
  },
  {
    title: '3 · 订单流程',
    text: '销售创建订单后提交；订单金额超过 1 万元需审批经理审批，审批通过后进入履约；驳回的订单可修改后重新提交。',
    chips: [
      { label: '订单 Order', objectId: 'order' },
      { label: '审批申请 Approval（推断）', objectId: 'approval' },
      { label: '生命周期 · 订单状态机' },
    ],
    generatable: true,
  },
  {
    title: '4 · 产品与明细',
    text: '订单由多条明细组成，每条明细引用一个产品及数量；产品维护名称、价格、分类与上下架状态。',
    chips: [
      { label: '订单明细 OrderItem（推断）', objectId: 'orderItem' },
      { label: '产品 Product', objectId: 'product' },
    ],
  },
];

/** 需求文档抽屉：段落与本体元素双向溯源，段落可触发"生成候选"（正向建模入口）。 */
export function RequirementDrawer() {
  const close = () => studioStore.set({ drawer: null });
  const jump = (objectId?: string) => {
    if (!objectId) return;
    studioStore.set({ drawer: null, selectedObjectId: objectId, view: 'canvas' });
  };
  return (
    <div className="ont-drawer left">
      <div className="ont-drawer-head">
        需求文档 · 订单中心 <span className="ont-mono">documents/requirement.md</span>
        <button className="x" onClick={close}>✕</button>
      </div>
      <div className="ont-drawer-body">
        {REQ_SECTIONS.map((sec) => (
          <div className="ont-req-sec" key={sec.title}>
            <h4>{sec.title}</h4>
            <p>{sec.text}</p>
            {sec.chips.length > 0 && (
              <div className="ont-req-link">
                已建模：
                {sec.chips.map((chip) => (
                  <span key={chip.label} className="ont-chip" onClick={() => jump(chip.objectId)}>
                    {chip.label}
                  </span>
                ))}
                {sec.generatable && (
                  <button
                    className="ont-small-btn"
                    onClick={() => studioStore.set({ drawer: null, wizardOpen: true })}
                  >
                    从本段生成候选
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        <p className="ont-hint">
          需求文档即 F_APPLICATION_DOCUMENT 的 requirement 文档：段落与本体元素双向溯源（段落 hash
          记录于 Provenance），段落可触发"生成候选"（正向建模入口，与逆向建模向导对称）。
        </p>
      </div>
    </div>
  );
}
