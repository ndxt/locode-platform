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
