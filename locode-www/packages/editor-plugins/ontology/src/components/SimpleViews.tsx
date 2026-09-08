import React from 'react';
import { DIAGNOSTICS } from '../data/mockData';

const SEV_TEXT = { err: '错误', warn: '警告', info: '提示' } as const;

/** 底部诊断面板：severity/code/path/message/suggestions 统一格式（M1-003 契约）。 */
export function DiagnosticsBar() {
  const counts = { err: 0, warn: 0, info: 0 };
  DIAGNOSTICS.forEach((d) => {
    counts[d.severity] += 1;
  });
  return (
    <div className="ont-diag">
      <div className="ont-diag-head">
        诊断
        <span>
          <span className="ont-dot err" />
          {counts.err}
        </span>
        <span>
          <span className="ont-dot warn" />
          {counts.warn}
        </span>
        <span>
          <span className="ont-dot info" />
          {counts.info}
        </span>
        <button className="ont-fix-btn">一键修复（1 项可自动修复）</button>
      </div>
      <div className="ont-diag-list">
        {DIAGNOSTICS.map((d) => (
          <div className="ont-diag-row" key={d.code}>
            <span className="ont-sev">
              <span className={`ont-dot ${d.severity}`} />
              {SEV_TEXT[d.severity]}
            </span>
            <span className="ont-code">{d.code}</span>
            <span className="ont-path">{d.path}</span>
            <span className="ont-diag-msg">{d.message}</span>
            {d.actionLabel && <button className="ont-small-btn">{d.actionLabel}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function LifecycleView() {
  return (
    <div className="ont-pad-view">
      <div className="ont-mock-card">
        <strong>生命周期 · 订单状态机</strong>
        <div className="ont-lc-flow">
          <span className="ont-lc-state">草稿</span>
          <span className="ont-lc-trans">
            <span>提交订单 · 销售</span>
            <span className="arr">&#9654;</span>
          </span>
          <span className="ont-lc-state cur">待审批</span>
          <span className="ont-lc-trans">
            <span>审批订单 · 审批经理</span>
            <span className="arr">&#9654;</span>
          </span>
          <span className="ont-lc-state">已完成</span>
        </div>
        <div className="ont-lc-flow">
          <span className="ont-lc-state cur">待审批</span>
          <span className="ont-lc-trans">
            <span>驳回 · 审批经理</span>
            <span className="arr">&#9654;</span>
          </span>
          <span className="ont-lc-state">已驳回</span>
          <span className="ont-lc-trans">
            <span>重新提交 · 销售</span>
            <span className="arr">&#9654;</span>
          </span>
          <span className="ont-lc-state cur">待审批</span>
        </div>
        <p className="ont-hint">
          转换与 Action 双向关联：点击转换可跳转动作设计器；状态字段绑定 f_order.STATUS；流程关联：订单审批流
          flow_order_approve v3。
        </p>
      </div>
    </div>
  );
}

export function PolicyView() {
  return (
    <div className="ont-pad-view">
      <div className="ont-mock-card">
        <strong>策略矩阵 · 对象/动作 × 角色</strong>
        <table className="ont-matrix">
          <tbody>
            <tr>
              <th></th>
              <th>销售</th>
              <th>客服</th>
              <th>审批经理</th>
              <th>租户管理员</th>
              <th>Agent</th>
            </tr>
            <tr>
              <td style={{ textAlign: 'left' }}>客户 · 实例读</td>
              <td className="yes">✓</td>
              <td className="yes">✓</td>
              <td className="yes">✓</td>
              <td className="yes">✓</td>
              <td className="yes">✓</td>
            </tr>
            <tr>
              <td style={{ textAlign: 'left' }}>订单 · 实例读（数据范围）</td>
              <td className="yes">✓ 本人</td>
              <td className="yes">✓ 本部门</td>
              <td className="yes">✓ 全部</td>
              <td className="yes">✓</td>
              <td className="yes">✓ 受委派</td>
            </tr>
            <tr>
              <td style={{ textAlign: 'left' }}>提交订单（reversible-write）</td>
              <td className="yes">✓</td>
              <td className="no">—</td>
              <td className="no">—</td>
              <td className="yes">✓</td>
              <td className="yes">✓ 需确认令牌</td>
            </tr>
            <tr>
              <td style={{ textAlign: 'left' }}>取消订单（reversible-write）</td>
              <td className="yes">✓</td>
              <td className="no">—</td>
              <td className="no">—</td>
              <td className="yes">✓</td>
              <td className="no">— 禁止</td>
            </tr>
            <tr>
              <td style={{ textAlign: 'left' }}>审批订单（approval）</td>
              <td className="no">—</td>
              <td className="no">—</td>
              <td className="yes">✓</td>
              <td className="yes">✓</td>
              <td className="no">— 禁止</td>
            </tr>
          </tbody>
        </table>
        <p className="ont-hint">
          矩阵为只读投影：汇总 RoleFormula / OptDataScope / 敏感字段 /
          流程角色，编辑回到各源系统；schema 可见、实例可读、动作可预览/可执行四类权限分别评估（m0 权限矩阵
          §1）。
        </p>
      </div>
    </div>
  );
}

export function PreviewView() {
  return (
    <div className="ont-pad-view">
      <div className="ont-mock-card">
        <strong>生成预览 · 页面草稿（订单列表页）</strong>
        <table className="ont-itable">
          <tbody>
            <tr>
              <th>订单号</th>
              <th>客户</th>
              <th>金额</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
            <tr>
              <td className="ont-mono">SO20260901001</td>
              <td>云杉科技</td>
              <td>¥12,800</td>
              <td>待审批</td>
              <td>
                <button className="ont-small-btn">提交</button>{' '}
                <button className="ont-small-btn">取消</button>
              </td>
            </tr>
            <tr>
              <td className="ont-mono">SO20260901002</td>
              <td>恒润贸易</td>
              <td>¥3,600</td>
              <td>草稿</td>
              <td>
                <button className="ont-small-btn">提交</button>
              </td>
            </tr>
          </tbody>
        </table>
        <p className="ont-hint">
          列表列来自对象属性（已确认部分）；操作按钮来自动作类型，按风险等级决定确认弹窗；按钮可见性随策略矩阵。
        </p>
      </div>
      <div className="ont-mock-card">
        <strong>生成预览 · API 草稿（提交订单）</strong>
        <div className="ont-code-block">{`POST /api/ontology/actions/submitOrder
{
  "objectType": "Order",
  "objectKey": "SO20260901001",
  "params": { "remark": "客户要求月底前交付" },
  "confirmToken": "ctk_8f2e…"   // reversible-write 需确认令牌
}`}</div>
        <p className="ont-hint">生成结果为草稿，差异视图对照现有 opt_submit_order；评审通过后才发布为 DDE API。</p>
      </div>
    </div>
  );
}

export function RuntimeView() {
  return (
    <div className="ont-pad-view">
      <div className="ont-mock-card">
        <strong>运行探索 · 订单实例（已按当前用户数据范围过滤）</strong>
        <table className="ont-itable">
          <tbody>
            <tr>
              <th>订单号</th>
              <th>客户</th>
              <th>金额</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
            <tr>
              <td className="ont-mono">SO20260901001</td>
              <td>云杉科技</td>
              <td>¥12,800</td>
              <td>待审批</td>
              <td>
                <button className="ont-small-btn">预览动作</button>{' '}
                <button className="ont-small-btn">时间线</button>
              </td>
            </tr>
            <tr>
              <td className="ont-mono">SO20260901002</td>
              <td>恒润贸易</td>
              <td>¥3,600</td>
              <td>草稿</td>
              <td>
                <button className="ont-small-btn">预览动作</button>{' '}
                <button className="ont-small-btn">时间线</button>
              </td>
            </tr>
            <tr>
              <td className="ont-mono">SO20260831007</td>
              <td>云杉科技</td>
              <td>¥56,000</td>
              <td>已完成</td>
              <td>
                <button className="ont-small-btn">时间线</button>
              </td>
            </tr>
          </tbody>
        </table>
        <p className="ont-hint">
          实例直接查业务库（ADR-1，不做实例同步）；敏感字段按当前用户脱敏；preview 无副作用，execute
          需确认令牌；时间线聚合本体审计、流程实例与操作日志（ONT-EXT-004）。
        </p>
      </div>
    </div>
  );
}
