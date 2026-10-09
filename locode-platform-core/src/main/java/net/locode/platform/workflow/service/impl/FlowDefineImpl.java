package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dto.FlowCopyCommand;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowPublicationDigest;
import net.locode.platform.workflow.service.utils.PageBindingSupport;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@Transactional
public class FlowDefineImpl implements FlowDefine {

    //private static Logger logger = LoggerFactory.getLogger(FlowDefineImpl.class);
    @Autowired
    private FlowInfoDao flowInfoDao;

    @Autowired
    private ModuleInfoDao moduleInfoDao;

    private static class FlowIdMap {
        //这个Map放在这儿有一定的耦合性 重构成一个类
        public final Map<String, String> nodeTagToId;
        public final Map<String, String> transTagToId;
        public FlowIdMap() {
            nodeTagToId = new HashMap<>();
            transTagToId = new HashMap<>();
        }
    }

    @Override
    @Transactional(readOnly = true)
    public List<FlowInfo> listFlowInfos(Map<String, Object> filterMap, PageDesc pageDesc) {
        return flowInfoDao.listObjectsByProperties(filterMap, pageDesc);
    }

    @Override
    @Transactional(readOnly = true)
    public JSONArray listFlowForSelectedByModule(String moduleId) {
        ModuleInfo moduleInfo = moduleInfoDao.getModuleById(moduleId);
        if(moduleInfo == null){
            return null;
        }
        Set<String> moduleIds = new HashSet<>();
        moduleIds.add(moduleId);
        // An explicitly selected common module already defines the complete option scope.
        if (!"C".equals(moduleInfo.getModuleType())) {
            ModuleInfo commonModule = moduleInfoDao.getCommonModule(moduleInfo.getApplicationId());
            if (commonModule != null) {
                moduleIds.add(commonModule.getModuleId());
            }
        }
        return flowInfoDao.listFlowMapByModules(moduleIds);
    }

    @Override
    @Transactional(readOnly = true)
    public List<FlowInfo> listFlowsByCode(String flowCode, PageDesc pageDesc) {
        return flowInfoDao .getAllVersionFlowsByCode(flowCode, pageDesc);
    }

    private FlowInfo createFlowDefByJSON(JSONObject jsonDef, String flowCode, Integer version, FlowIdMap flowData, FlowInfo flow) {
        FlowInfo flowDef = jsonDef.toJavaObject(FlowInfo.class);// new FlowInfo();
        flowDef.setFlowCode(flowCode);
        flowDef.setFlowVersion(version);
        //getStartNode
        flowData.nodeTagToId.clear();
        flowData.transTagToId.clear();
        String startNodeId = null;
        for (NodeInfo node : flowDef.getNodeList()) {
            if (NodeInfo.NODE_TYPE_START.equals(node.getNodeType())) {
                startNodeId = node.getNodeId();
            }
            String thisNodeId = UuidOpt.getUuidAsString32();
            flowData.nodeTagToId.put(node.getNodeId(), thisNodeId);
            node.setNodeId(thisNodeId);
            // 节点的moduleId默认和流程的moduleId一致。
            if (StringUtils.isBlank(node.getModuleId())) {
                node.setModuleId(flow.getModuleId());
            }
            // 节点的applicationId默认和流程的applicationId一致。
            if (StringUtils.isBlank(node.getApplicationId())) {
                node.setApplicationId(flow.getApplicationId());
            }
            //这个前端应该检测
            if (StringUtils.isBlank(node.getNodeName())) {
               if(NodeInfo.NODE_TYPE_END.equals(node.getNodeType())){
                   node.setNodeName(I18nSupport.getMessage("workflow.node.name.end"));
               } else if(NodeInfo.NODE_TYPE_ROUTE.equals(node.getNodeType())){
                   node.setNodeName(I18nSupport.getMessage("workflow.node.name.router"));
               } else if(NodeInfo.NODE_TYPE_START.equals(node.getNodeType())){
                    node.setNodeName(I18nSupport.getMessage("workflow.node.name.start"));
               } else if(NodeInfo.NODE_TYPE_AUTO.equals(node.getNodeType())){
                   node.setNodeName(I18nSupport.getMessage("workflow.node.name.auto"));
               } else if(NodeInfo.NODE_TYPE_SYNC.equals(node.getNodeType())){
                   node.setNodeName(I18nSupport.getMessage("workflow.node.name.sync"));
               } else {
                   node.setNodeName(StringUtils.isBlank(node.getNodeCode())?node.getNodeId():node.getNodeCode());
               }
            }
        }

        for (FlowTransition tran : flowDef.getTransList()) {
            String fromNodeId = flowData.nodeTagToId.get(tran.getStartNodeId());
            String toNodeId = flowData.nodeTagToId.get(tran.getEndNodeId());
            if (Strings.CS.equals(startNodeId, tran.getStartNodeId())) {
                flowDef.setFirstNodeId(toNodeId);
            }
            tran.setStartNodeId(fromNodeId);
            tran.setEndNodeId(toNodeId);
            String thisTransId = UuidOpt.getUuidAsString32();
            flowData.transTagToId.put(tran.getTransId(), thisTransId);
            tran.setTransId(thisTransId);
        }
        return flowDef;
    }

    @Override
    public void saveNewFlowDefine(FlowInfo wfDef) {
        // 将 流程定义格式保存到 版本为 0 的记录中
        wfDef.setFlowVersion(0);
        wfDef.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        wfDef.setFlowState(FlowInfo.FLOW_STATE_DRAFT);
        flowInfoDao.saveNewObject(wfDef);
    }

    @Override
    @Transactional
    public void updateFlowDefine(FlowInfo flowDef) {
        flowDef.setFlowVersion(0);
        flowDef.setFlowState(FlowInfo.FLOW_STATE_DRAFT);
        flowDef.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        flowInfoDao.updateObject(flowDef);
    }

    private void checkFlowDef(FlowInfo newFlowDef) {
        //验证流程节点定义
        for (NodeInfo nd : newFlowDef.getNodeList()) {
            if (NodeInfo.NODE_TYPE_SUBFLOW.equals(nd.getNodeType())) {
                if (StringUtils.isBlank(nd.getSubFlowCode()))
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.subflow_no_code", nd.getNodeName()));
            } else if (NodeInfo.NODE_TYPE_OPT.equals(nd.getNodeType())) {
                if (StringUtils.isBlank(nd.getOptCode()))
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.node_no_opt_code", nd.getNodeName()));
                // P2-1：页面绑定格式校验（存在性校验由前端发布诊断负责，此处维持零依赖）
                String bindingError = PageBindingSupport.validateFormat(nd.getOptParam());
                if (bindingError != null) {
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.node_bad_page_binding",
                        nd.getNodeName(), bindingError));
                }
                // E5（交叉检查）：审批节点必须配置环节代码——结论变量全局副本
                // _approveResult_<nodeCode> 与轮次人员变量 cu_<nodeCode> 均依赖 nodeCode，
                // 缺失时跨环节消费无声缺数据
                if (PageBindingSupport.parseApproveRule(nd.getOptParam()) != null
                        && StringUtils.isBlank(nd.getNodeCode())) {
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.node_bad_page_binding",
                        nd.getNodeName(), "审批节点（approve 键）必须配置环节代码 nodeCode"));
                }
                if (StringUtils.isBlank(nd.getRoleType()))
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.node_no_role_type", nd.getNodeName()));
                else if (SysUserFilterEngine.ROLE_TYPE_ENGINE.equalsIgnoreCase(nd.getRoleType())) {
                    if (StringUtils.isBlank(nd.getPowerExp()))
                        throw new ObjectException(I18nSupport.getMessage("workflow.611.node_no_power_exp", nd.getNodeName()));
                } else {
                    if (StringUtils.isBlank(nd.getRoleCode())
                        && !"NO".equals(nd.getRoleType()) //不设置角色，提交时指定用户  lockOptUser = true ， workUserCode = 指定的人员
                        && !SysUserFilterEngine.ROLE_TYPE_ENGINE.equals(nd.getRoleType()))
                        throw new ObjectException(I18nSupport.getMessage("workflow.611.node_no_role_code", nd.getNodeName()));
                }
            } else if (NodeInfo.NODE_TYPE_AUTO.equals(nd.getNodeType())) {
                if (StringUtils.isBlank(nd.getUnitExp())) {
                    nd.setUnitExp("D(P)");
                }
                if (StringUtils.isBlank(nd.getRoleType())) {
                    nd.setRoleType(SysUserFilterEngine.ROLE_TYPE_ENGINE);
                    nd.setPowerExp("U(P)");
                }
                if (NodeInfo.AUTO_NODE_OPT_CODE_CALL.equals(nd.getOptType())
                    && StringUtils.isBlank(nd.getOptCode())) {
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.node_no_opt_code", nd.getNodeName()));
                } else if (NodeInfo.AUTO_NODE_OPT_CODE_SCRIPT.equals(nd.getOptType())
                    && (nd.getOptParam() == null || StringUtils.isBlank(nd.getOptParam().getString("script")))) {
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.auto_node_no_script", nd.getNodeName()));
                }
            } else if (NodeInfo.NODE_TYPE_ROUTE.equals(nd.getNodeType())) {
                if (StringUtils.isBlank(nd.getOptType())) {
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.router_no_type", nd.getNodeName()));
                }
            }
        }

        //检查 流转定义
        for (FlowTransition tran : newFlowDef.getTransList()) {
            if (StringUtils.isBlank(tran.getTransCondition())) {
                NodeInfo nd = newFlowDef.getFlowNodeById(tran.getStartNodeId());
                if (nd != null && NodeInfo.NODE_TYPE_ROUTE.equals(nd.getNodeType()) &&
                    (NodeInfo.ROUTER_TYPE_BRANCH.equals(nd.getOptType())
                        || NodeInfo.ROUTER_TYPE_PARALLEL.equals(nd.getOptType()))) {
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.trans_no_condition", tran.getTransName()));
                }
            }
        }
    }

    @Override
    @Transactional
    public int publishFlowDef(String flowCode, String expectedDraftDigest) {
        // 必须加入调用方事务（REQUIRED）：工作区同步 commit 在外层事务中先保存草稿再发布，
        // 若挂起外层事务另开新连接（旧实现 NOT_SUPPORTED + TransactionTemplate），新事务
        // 更新草稿行时会等待外层事务持有的行锁，形成同线程跨连接自死锁（表现为
        // Lock wait timeout）；且新事务快照读不到外层未提交的草稿，会发布旧内容。
        // 并发发布的串行化由 publishFlowDefInside 开头的 DB 行锁保证。
        return publishFlowDefInside(flowCode, expectedDraftDigest);
    }

    private int publishFlowDefInside(String flowCode, String expectedDraftDigest) {
        // 锁定草稿行，串行化同一流程的并发发布：持有该行锁直至事务提交，
        // 后续发布者等待锁释放后才能读取最新版本号
        flowInfoDao.lockFlowDraft(flowCode);
        // 将流程从 XML 格式中解析出来
        FlowInfo flowDef = flowInfoDao.getFlowDefineWithReferencesById(flowCode, 0);
        if (flowDef == null) {
            return 0;
        }
        if (Boolean.TRUE.equals(flowDef.isDeleted())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程已在回收站，请先恢复再发布");
        }
        if (flowDef.getFlowJsonDesc()==null) {
            throw new ObjectException(I18nSupport.getMessage("workflow.611.flow_no_content"));
        }
        if (expectedDraftDigest != null && !expectedDraftDigest.equals(
                FlowPublicationDigest.digest(flowDef))) {
            throw new ObjectException(409,
                    I18nSupport.getMessage("error.workflow.publication_draft_changed"));
        }
        // 获取新的版本号
        int nCurVersion = flowInfoDao.getLastVersion(flowDef.getFlowCode());
        if (expectedDraftDigest != null && nCurVersion > 0) {
            FlowInfo published = flowInfoDao.getFlowDefineWithReferencesById(flowCode, nCurVersion);
            if (FlowPublicationDigest.hasRunnableDefinition(published)
                    && expectedDraftDigest.equals(FlowPublicationDigest.digest(published))) {
                return nCurVersion;
            }
        }
        int newVersion = nCurVersion + 1;
        FlowIdMap flowData = new FlowIdMap();
        FlowInfo newFlowDef =
            createFlowDefByJSON(flowDef.getFlowJsonDesc(), flowDef.getFlowCode(), newVersion, flowData, flowDef);
        // 添加验证流程定义验证
        checkFlowDef(newFlowDef);
        resetNodeTransIdToJSON(flowDef.getFlowJsonDesc(), newFlowDef, flowData);
        // 保存新版本的流程,状态设置为正常
        newFlowDef.setFlowDesc(flowDef.getFlowDesc());
        newFlowDef.setFlowName(flowDef.getFlowName());
        newFlowDef.setFlowClass(flowDef.getFlowClass());
        newFlowDef.setModuleId(flowDef.getModuleId());
        newFlowDef.setTimeLimit(flowDef.getTimeLimit());
        newFlowDef.setExpireOpt(flowDef.getExpireOpt());
        newFlowDef.setExpireCallApi(flowDef.getExpireCallApi());
        newFlowDef.setWarningParam(flowDef.getWarningParam());
        newFlowDef.setLastUpdator(flowDef.getLastUpdator());
        newFlowDef.setLastUpdateTime(flowDef.getLastUpdateTime());

        newFlowDef.setFlowPublishTime(DatetimeOpt.currentUtilDate());
        //newFlowDef.setFirstNodeId(flowData.firstNodeId);
        newFlowDef.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        //复制相关节点信息
        //newFlowDef.getWfFlowStages()
        //修复数据遗漏的bug
        newFlowDef.setTopUnit(flowDef.getTopUnit());
        newFlowDef.setApplicationId(flowDef.getApplicationId());

        flowInfoDao.saveNewObject(newFlowDef);
        flowInfoDao.saveObjectReferences(newFlowDef);

        //将0版本更新为已发布
        flowDef.setFlowState(FlowInfo.FLOW_STATE_PUBLISHED);
        flowInfoDao.updateObject(flowDef);

        //将非0老版本流程状态改为已过期
        if (nCurVersion > 0) {
            FlowInfo oldflowDef = flowInfoDao.getFlowDefineById(flowDef.getFlowCode(), nCurVersion);
            if (oldflowDef != null) {
                oldflowDef.setFlowState(FlowInfo.FLOW_STATE_INVALID);
                flowInfoDao.updateObject(oldflowDef);
            }
        }
        return newVersion;
    }

    private void resetNodeTransIdToJSON(JSONObject defJson, FlowInfo newFlowDef, FlowIdMap flowData) {
        JSONArray nodes = defJson.getJSONArray("nodeList");
        for (Object nodeObj : nodes) {
            String nodeId = ((JSONObject) nodeObj).getString("nodeId");
            ((JSONObject) nodeObj).put("nodeId", flowData.nodeTagToId.get(nodeId));
        }

        JSONArray trans = defJson.getJSONArray("transList");
        for (Object tranObj : trans) {
            JSONObject transJson = (JSONObject) tranObj;
            String transId = transJson.getString("transId");
            transJson.put("transId", flowData.transTagToId.get(transId));
            String startNodeId = transJson.getString("startNodeId");
            transJson.put("startNodeId", flowData.nodeTagToId.get(startNodeId));
            String endNodeId = transJson.getString("endNodeId");
            transJson.put("endNodeId", flowData.nodeTagToId.get(endNodeId));
        }

        newFlowDef.setFlowJsonDesc(defJson);
    }

    @Override
    @Transactional(readOnly = true)
    public FlowInfo getFlowInfo(String flowCode, int version) {
        return flowInfoDao.getFlowDefineWithReferencesById(flowCode, version);
    }

    @Override
    @Transactional(readOnly = true)
    public FlowInfo getLastVersionFlowInfo(String flowCode) {
        int version = flowInfoDao.getLastVersion(flowCode);
        return getFlowInfo(flowCode, version);
    }


    @Override
    @Transactional(readOnly = true)
    public JSONObject getFlowDefJson(String flowCode, int version) {
        // 获得某个特定版本的流程定义 文本
        FlowInfo flowDef = flowInfoDao.getFlowDefineById(flowCode, version);
        if (flowDef == null)
            return null;
        return flowDef.getFlowJsonDesc();
    }


    @Override
    @Transactional
    public void disableFlow(String flowCode) {
        flowInfoDao.lockFlowDraft(flowCode);
        //将最新版本的流程定义的状态更改为禁用 D
        FlowInfo flowDef = flowInfoDao.getLastVersionFlowByCode(flowCode);
        flowDef.setFlowState(FlowInfo.FLOW_STATE_FORBIDDEN);
        flowInfoDao.updateObject(flowDef);
    }

    @Override
    @Transactional
    public void enableFlow(String flowCode) {
        flowInfoDao.lockFlowDraft(flowCode);
        //将最新版本的流程定义的状态更改为正常 B
        FlowInfo flowDef = flowInfoDao.getLastVersionFlowByCode(flowCode);
        flowDef.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfoDao.updateObject(flowDef);
    }

    @Override
    @Transactional
    public void moveToRecycleBin(String flowCode) {
        flowInfoDao.lockFlowDraft(flowCode);
        flowInfoDao.moveToRecycleBin(flowCode);
    }

    @Override
    @Transactional
    public void recoverFromRecycleBin(String flowCode) {
        flowInfoDao.lockFlowDraft(flowCode);
        flowInfoDao.recoverFromRecycleBin(flowCode);
    }

    @Override
    @Transactional
    public void deleteFromRecycleBin(String applicationId, List<String> flowCodes) {
        if(flowCodes != null && !flowCodes.isEmpty()){
            for(String flowCode : flowCodes){
                this.flowInfoDao.lockFlowDraft(flowCode);
                this.flowInfoDao.deleteFlowByCode(applicationId, flowCode);
            }
        }
    }

    @Override
    public FlowInfo prepareFlowCopy(FlowCopyCommand parameters) {
        int version = parameters.getVersion() == null ? 0 : parameters.getVersion();
        FlowInfo source = flowInfoDao.getFlowDefineById(parameters.getFlowCode(), version);
        if (source == null) return null;
        FlowInfo copy = JSON.parseObject(JSON.toJSONString(source), FlowInfo.class);
        copy.setFlowCode(null);
        copy.setFlowVersion(0);
        copy.setFlowName(parameters.getFlowName());
        // 复制产生独立对象，不能继承离线导入的来源身份。
        copy.setSourceId(null);
        copy.setDeleted(false);
        return copy;
    }
}
