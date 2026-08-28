package net.locode.platform.workflow.dto;

/**
 * 审批组收敛判定结果（三分）：
 * <ul>
 *   <li>{@link #PASS} 通过——关闭兄弟实例，写结论变量，流向通过出口线；</li>
 *   <li>{@link #REJECT} 否决——关闭兄弟实例，写结论变量，按拒绝策略执行；</li>
 *   <li>{@link #PENDING} 未定——本实例正常完成，不触发流转（组未收敛时出口由组收敛一次性决定）。</li>
 * </ul>
 */
public enum ApproveVerdict {
    PASS, REJECT, PENDING
}
