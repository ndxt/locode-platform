package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.service.FlowInstanceCleanupService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

/**
 * 工作流流程实例清理服务实现：级联删除依赖数据 + 主表。
 */
@Service
@Transactional
public class FlowInstanceCleanupServiceImpl implements FlowInstanceCleanupService {

    @Autowired
    private FlowEventDao flowEventDao;
    @Autowired
    private FlowWarningDao flowWarningDao;
    @Autowired
    private FlowVariableDao flowVariableDao;
    @Autowired
    private FlowOrganizeDao flowOrganizeDao;
    @Autowired
    private FlowWorkTeamDao flowWorkTeamDao;
    @Autowired
    private FlowStageDao flowStageDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;
    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Override
    public void cleanupFlowInstance(String flowInstId) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("flowInstId", flowInstId);
        // 先清理依赖数据，再删除节点和流程实例，避免遗留孤儿数据或触发外键约束。
        flowEventDao.deleteObjectsByProperties(filterMap);
        flowWarningDao.deleteObjectsByProperties(filterMap);
        flowVariableDao.deleteObjectsByProperties(filterMap);
        flowOrganizeDao.deleteObjectsByProperties(filterMap);
        flowWorkTeamDao.deleteObjectsByProperties(filterMap);
        flowStageDao.deleteObjectsByProperties(filterMap);
        nodeInstanceDao.deleteObjectsByProperties(filterMap);
        flowInstanceDao.deleteObjectById(flowInstId);
    }
}
