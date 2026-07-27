package net.locode.platform.workflow.service;

import com.centit.support.common.LeftRightPair;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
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
     * 校验 userCode 是否有权处理节点实例的任务：本人或经委托授权。
     *
     * @param nodeInst 节点实例
     * @param userCode 待校验用户
     * @return 实际处理人 userCode；无权返回 null
     */
    String checkTaskGrantor(NodeInstance nodeInst, String userCode);
}
