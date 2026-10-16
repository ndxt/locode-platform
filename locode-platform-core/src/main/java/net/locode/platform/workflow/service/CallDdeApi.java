package net.locode.platform.workflow.service;

import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;

/**
 *
 * 节点事件接口
 *
 * @author codefan
 *  2013-7-10
 * @version 4.0.0
 */
@SuppressWarnings("unused")
public interface CallDdeApi {

    /**
     * 自动运行节点所指向的spring bean需要实现这个接口
     * @param flowInst 流程实例
     * @param nodeInst 节点实例
     * @param nodeInfo 用户自定义操作参数
     * @param optUserCode 当前操作用户
     * @return true 需要运行后调用自动提交，false 则不需要，一般在函数内部已经调用submitNode
     * DDE API 返回明确错误或未确认结果时抛受控异常；不自动提交或重试原 API。
     */
    boolean runAutoOperator(FlowVariableTranslate varTrans, FlowInstance flowInst, NodeInstance nodeInst,
                            NodeInfo nodeInfo, String optUserCode, FlowOptParamOptions options);


}
