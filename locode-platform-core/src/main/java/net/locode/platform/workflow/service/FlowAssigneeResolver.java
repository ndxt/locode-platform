package net.locode.platform.workflow.service;

import com.centit.support.common.LeftRightPair;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;

import java.util.Set;

/**
 * 工作流人员/机构解析服务：从 FlowEngineImpl 拆出的人员上下文构建、节点操作人/机构计算、任务授权校验。
 * <p>迁入 {@code createCalcUserUnitContext} / {@code calcNodeUnitAndOperator}(2 重载) / {@code checkTaskGrantor}。
 * 路由服务 {@link FlowRoutingService} 的分支/并行条件计算依赖本服务的人员上下文。
 */
public interface FlowAssigneeResolver {

    /** 人员公式前缀：流程发起人（A3-5，initiator.deptManager / initiator.leader） */
    String FORMULA_INITIATOR_PREFIX = "initiator.";
    /** 人员公式前缀：上一办理人（A3-5，preApprover.deptManager / preApprover.leader） */
    String FORMULA_PRE_APPROVER_PREFIX = "preApprover.";

    /**
     * 构建人员/机构过滤计算上下文：注入 L(上次本节点)/P(前一节点)/C(本次提交)/F(流程) 四组内置用户与机构变量。
     *
     * @param flowInst    流程实例
     * @param preNodeInst 当前节点实例
     * @param nodeToken   运行令牌
     * @param nextOptNode 下一业务节点定义
     * @param options     提交参数
     * @param varTrans    流程变量翻译
     * @return 人员/机构过滤计算上下文
     */
    UserUnitFilterCalcContext createCalcUserUnitContext(FlowInstance flowInst, NodeInstance preNodeInst,
                                                        String nodeToken, NodeInfo nextOptNode,
                                                        FlowOptParamOptions options, FlowVariableTranslate varTrans);

    /**
     * 计算下一节点的机构与操作人（先构建上下文再计算）。
     *
     * @return LeftRightPair：左为机构集合，右为操作人集合
     */
    LeftRightPair<Set<String>, Set<String>> calcNodeUnitAndOperator(FlowInstance flowInst, NodeInstance preNodeInst,
                                                                    String nodeToken, NodeInfo nextOptNode,
                                                                    FlowOptParamOptions options, FlowVariableTranslate varTrans);

    /**
     * 计算下一节点的机构与操作人（复用已构建的上下文）。
     *
     * @return LeftRightPair：左为机构集合，右为操作人集合
     */
    LeftRightPair<Set<String>, Set<String>> calcNodeUnitAndOperator(UserUnitFilterCalcContext context,
                                                                    FlowInstance flowInst, String nodeToken, NodeInfo nextOptNode,
                                                                    FlowOptParamOptions options, FlowVariableTranslate varTrans);

    /**
     * 校验待办的办理权限：动态岗位使用实例租户和待办单位的任职，具名办理人可按有效委托代办。
     *
     * @param nodeInst 节点实例
     * @param userCode 待校验用户
     * @return 被授权代办时返回委托人，直接办理时返回 userCode，无权返回 null
     */
    String checkTaskGrantor(NodeInstance nodeInst, String userCode);

    /**
     * 审批人员公式解析（A3-5，§4.5 人员公式函数）：{@code initiator.deptManager}
     * （流程发起人所在部门的主管）、{@code preApprover.leader}（上一办理人的
     * 逐级上级主管）类表达式换算为具体人员集合。
     * deptManager 优先使用流程/上一节点的明确单位，验证同租户有效单位及目标人任职；
     * 未指定单位时只接受唯一有效工作关系（F）单位，不取从属关系（T）或列表首项。
     * 已识别 deptManager 缺少、歧义或无主管时抛出受控校验错误，不退回字面人员或常规分配。
     *
     * @param flowInst    流程实例（发起人来源）
     * @param preNodeInst 上一节点实例（上一办理人来源，preApprover 前缀使用；可为 null）
     * @param formula     人员公式表达式
     * @return 解析出的原生主管集合；非公式形态（无保留前缀）或其他公式解析失败返回 null，
     *         由调用方按流程变量名/字面 userCode 处理
     */
    Set<String> calcFormulaApprover(FlowInstance flowInst, NodeInstance preNodeInst, String formula);
}
