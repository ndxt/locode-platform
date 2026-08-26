package net.locode.platform.workflow.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowStage;
import net.locode.platform.workflow.po.FlowWarning;
import net.locode.platform.workflow.po.NodeInstance;

import java.util.List;
import java.util.Map;

/**
 * 工作流运行时实体读取服务。
 * <p>
 * 负责按实例/节点 ID 加载运行时实体，以及需要少量字段补全的运行时节点列表。
 * 不承担 Web 权限或 DDE 业务角色权限；调用方的租户归属校验由相应适配层和守卫完成。
 */
public interface FlowRuntimeQueryService {

    FlowInstance getFlowInstById(String flowInstId);

    NodeInstance getNodeInstById(String nodeInstId);

    FlowStage getFlowStageByNodeInstId(String nodeInstId);

    Map<String, String> listFlowNodeForCreate(String flowInstId);

    List<NodeInstance> listNodeInstanceByNodeCode(String flowInstId, String nodeCode);

    List<NodeInstance> listFlowInstNodes(String flowInstId);

    /**
     * 查询实例最近变动的节点（LAST_UPDATE_TIME 在当前时间往前一个时间段内的节点），
     * 返回结构与 {@link #listFlowInstNodes(String)} 一致（含 nodeName 与 optParamsJson）。
     * 供"操作后对账同步待办"等增量同步场景使用。
     *
     * @param flowInstId 流程实例 ID
     * @param timeSpan 时间段（如 30 分钟、1 天），空时等价于查询全部
     * @return 最近变动的节点实例列表（按创建时间排序）
     */
    List<NodeInstance> listRecentlyUpdatedNodes(String flowInstId, com.centit.support.common.DateTimeSpan timeSpan);

    List<NodeInstance> listFlowActiveNodes(String flowInstId);

    List<FlowStage> listStageInstByFlowInstId(String flowInstId);

    // ===== 流程预警查询（原 FlowEngine.listFlowWarning*） =====

    List<FlowWarning> listFlowWarning(Map<String, Object> filterMap, PageDesc pageDesc);

    List<FlowWarning> listFlowWarningByInst(String flowInstId, PageDesc pageDesc);

    List<FlowWarning> listFlowWarningByNodeInst(String nodeInstId, PageDesc pageDesc);

    List<FlowWarning> listFlowWarningByWarningCode(String warningCode, PageDesc pageDesc);

    /**
     * 超时死信清单（R-C）：warningType='D'（重试超限）记录，按租户分页。
     */
    List<FlowWarning> listDeadLetterWarnings(String topUnit, PageDesc pageDesc);
}
