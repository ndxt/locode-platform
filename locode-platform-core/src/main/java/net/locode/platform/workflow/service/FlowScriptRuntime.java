package net.locode.platform.workflow.service;

import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;

import java.util.Map;

public interface FlowScriptRuntime {
    /**
     * 运行流程脚本，流程脚本包括以下 17 个函数：
     *
     * <p>变量类：</p>
     * <ul>
     *   <li>setValue(字符串常量 name, 表达式 formula); // 计算变量（仅写入本次运行上下文）</li>
     *   <li>saveValue(字符串常量 name, 表达式 formula); // 计算变量，并保存到本节点的变量表中</li>
     *   <li>saveGlobalValue(字符串常量 name, 表达式 formula); // 计算变量，并保存到流程全局变量表</li>
     *   <li>saveSuperValue(字符串常量 name, 表达式 formula); // 计算变量，并保存到父层级（上游节点）变量表</li>
     *   <li>saveParentValue(字符串常量 name, 表达式 formula); // 计算变量，并保存到父流程实例的变量表</li>
     * </ul>
     *
     * <p>人员/机构类：</p>
     * <ul>
     *   <li>setNextOptUser(表达式 user); // 设置下一个交互节点的操作人员</li>
     *   <li>deleteFlowWorkTeam(字符串常量 roleCode); // 清除办件角色</li>
     *   <li>assignFlowWorkTeam(字符串常量 roleCode, 表达式 users); // 设置办件角色</li>
     *   <li>deleteFlowOrganize(字符串常量 roleCode); // 清除流程机构组</li>
     *   <li>assignFlowOrganize(字符串常量 roleCode, 表达式 units); // 设置流程机构组</li>
     * </ul>
     *
     * <p>节点/流程控制类：</p>
     * <ul>
     *   <li>closeNodes(字符串常量 nodeCode); // 根据环节代码关闭节点</li>
     *   <li>closeAllIsolatedNodes(); // 关闭所有游离节点</li>
     *   <li>closeAllOtherNodes(); // 关闭所有其他节点，非本节点全部关闭</li>
     *   <li>runIf(表达式 condition, 函数 trueFn[, 函数 falseFn]); // 条件执行</li>
     * </ul>
     *
     * <p>消息/事件类：</p>
     * <ul>
     *   <li>event(字符串常量 eventName[, 表达式 param]); // 向本流程发送流程事件</li>
     *   <li>parentEvent(字符串常量 eventName[, 表达式 param]); // 向父流程发送流程事件</li>
     *   <li>sendMessage(表达式 receivers, 表达式 subject, 表达式 content); // 发送系统通知消息</li>
     * </ul>
     *
     * <p>错误语义：未知函数名、括号缺失直接抛错；各函数参数为空或业务对象不存在时当前为
     * 静默跳过（记 warn 日志），详见实现类 {@code logSkippedFunction}。</p>
     *
     * @param script  执行的脚本
     * @param flowInst 流程实例
     * @param nodeInst 节点实例
     * @param varTrans 变量
     * @param options 运行参数
     * @return 所有变量列表
     */
    Map<String, Object> runFlowScript(String script,
                                      FlowInstance flowInst,
                                      NodeInstance nodeInst,
                                      FlowVariableTranslate varTrans,
                                      FlowOptParamOptions options);

    /**
     * 面向组件层（DDE flowScript 组件等）的便捷入口：在服务层内构造变量翻译器
     * （含父流程链、机构、办件角色的装载）后运行脚本，调用方无需接触 DAO。
     *
     * @param script  执行的脚本
     * @param flowInst 流程实例（已通过租户校验）
     * @param nodeInst 节点实例（已通过归属校验）
     * @param options 运行参数
     * @return 所有变量列表
     */
    Map<String, Object> runFlowScriptWithTranslate(String script, FlowInstance flowInst,
                                                   NodeInstance nodeInst, FlowOptParamOptions options);
}
