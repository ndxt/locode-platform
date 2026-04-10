package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringRegularOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.CachedObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import jakarta.annotation.PostConstruct;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.SystemUserUnitFilterCalcContext;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.service.FlowDefine;
import org.apache.commons.collections4.MapUtils;
import org.apache.commons.lang3.StringUtils;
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
    private RoleFormulaDao roleFormulaDao;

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

    @PostConstruct
    public void registerDictionary() {
        CodeRepositoryUtil.registerExtendedCodeRepo(
            "flowCode", new CachedObject<>(() -> flowInfoDao.listFlowCodeNameMap())
        );
    }

    @Override
    public JSONArray listFlowByModule(String moduleId, String flowName, PageDesc pageDesc) {
        return flowInfoDao.listFlowViewByModule(moduleId, flowName, pageDesc);
    }

    @Override
    public JSONArray listFlowForSelectedByModule(String moduleId) {
        ModuleInfo moduleInfo = moduleInfoDao.getModuleById(moduleId);
        if(moduleInfo == null){
            return null;
        }
        Set<String> moduleIds = new HashSet<>();
        moduleIds.add(moduleId);
        ModuleInfo tyModuleInfo = moduleInfoDao.getCommonModule(moduleInfo.getApplicationId());
        if(tyModuleInfo != null){
            moduleIds.add(tyModuleInfo.getModuleId());
        }
        return flowInfoDao.listFlowMapByModules(moduleIds);
    }

    @Override
    @Transactional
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
        if (StringUtils.isBlank(flow.getModuleId())) {
            flow.setModuleId(flow.getModuleId());
        }
        if (StringUtils.isBlank(flow.getApplicationId())) {
            flow.setApplicationId(flow.getApplicationId());
        }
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
            if (StringUtils.equals(startNodeId, tran.getStartNodeId())) {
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
    public void updateFlowDefine(FlowInfo wfDef) {
        wfDef.setFlowVersion(0);
        flowInfoDao.updateObject(new String[]{
            "flowName", "flowDesc", "flowClass", "moduleId", "applicationId",
            "topUnit", "timeLimit", "expireOpt", "expireCallApi", "warningParam",
            "flowTag", "lastUpdator", "lastUpdateTime"
        }, wfDef);
    }

    @Override
    public void saveDraftFlowDefJson(String flowCode, JSONObject flowDefJson) {
        FlowInfo flowDef = flowInfoDao.getFlowDefineById(flowCode, 0);
        if (flowDef == null) {
            throw new ObjectException(I18nSupport.getMessage("workflow.604.flow_not_found"));
        }
        flowDef.setFlowVersion(0);
        flowDef.setFlowState(FlowInfo.FLOW_STATE_DRAFT);
        flowDef.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        // 获取流程信息
        flowDef.setFlowJsonDesc(flowDefJson);
        flowInfoDao.updateObject(new String[]{"flowJsonDesc"}, flowDef);
    }

    private void checkFlowDef(FlowInfo newFlowDef) {
        //验证流程节点定义
        for (NodeInfo nd : newFlowDef.getNodeList()) {
            if (NodeInfo.NODE_TYPE_SUBFLOW.equals(nd.getNodeType())) {
                if (StringRegularOpt.isNvl(nd.getSubFlowCode()))
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.subflow_no_code", nd.getNodeName()));
            } else if (NodeInfo.NODE_TYPE_OPT.equals(nd.getNodeType())) {
                if (StringRegularOpt.isNvl(nd.getOptCode()))
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.node_no_opt_code", nd.getNodeName()));
                if (StringRegularOpt.isNvl(nd.getRoleType()))
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.node_no_role_type", nd.getNodeName()));
                else if (SysUserFilterEngine.ROLE_TYPE_ENGINE.equalsIgnoreCase(nd.getRoleType())) {
                    if (StringRegularOpt.isNvl(nd.getPowerExp()))
                        throw new ObjectException(I18nSupport.getMessage("workflow.611.node_no_power_exp", nd.getNodeName()));
                } else {
                    if (StringRegularOpt.isNvl(nd.getRoleCode())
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
                    && StringRegularOpt.isNvl(nd.getOptCode())) {
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.node_no_opt_code", nd.getNodeName()));
                } else if (NodeInfo.AUTO_NODE_OPT_CODE_SCRIPT.equals(nd.getOptType())
                    && StringRegularOpt.isNvl(nd.getOptParam())) {
                    throw new ObjectException(I18nSupport.getMessage("workflow.611.auto_node_no_script", nd.getNodeName()));
                }
            } else if (NodeInfo.NODE_TYPE_ROUTE.equals(nd.getNodeType())) {
                if (StringRegularOpt.isNvl(nd.getOptType())) {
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
    public int publishFlowDef(String flowCode) {
        // 将流程从 XML 格式中解析出来
        FlowInfo flowDef = flowInfoDao.getFlowDefineWithReferencesById(flowCode, 0);
        if (flowDef == null) {
            return 0;
        }
        if (flowDef.getFlowJsonDesc()==null) {
            throw new ObjectException(I18nSupport.getMessage("workflow.611.flow_no_content"));
        }
        // 获取新的版本号
        int nCurVersion = flowInfoDao.getLastVersion(flowDef.getFlowCode());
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
        newFlowDef.setExpireCallApi(newFlowDef.getExpireCallApi());
        newFlowDef.setWarningParam(newFlowDef.getWarningParam());

        newFlowDef.setFlowPublishTime(DatetimeOpt.currentUtilDate());
        //newFlowDef.setFirstNodeId(flowData.firstNodeId);
        newFlowDef.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        //复制相关节点信息
        //newFlowDef.getWfFlowStages()
        //修复数据遗漏的bug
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
    public FlowInfo getFlowInfo(String flowCode, int version) {
        try {
            return flowInfoDao.getFlowDefineWithReferencesById(flowCode, version);
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public FlowInfo getLastVersionFlowInfo(String flowCode) {
        int version = flowInfoDao.getLastVersion(flowCode);
        return getFlowInfo(flowCode, version);
    }


    @Override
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
        //将最新版本的流程定义的状态更改为禁用 D
        FlowInfo flowDef = flowInfoDao.getLastVersionFlowByCode(flowCode);
        flowDef.setFlowState(FlowInfo.FLOW_STATE_FORBIDDEN);
        flowInfoDao.updateObject(flowDef);
    }

    @Override
    @Transactional
    public void enableFlow(String flowCode) {
        //将最新版本的流程定义的状态更改为正常 B
        FlowInfo flowDef = flowInfoDao.getLastVersionFlowByCode(flowCode);
        flowDef.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfoDao.updateObject(flowDef);
    }

    @Override
    @Transactional
    public void moveToRecycleBin(String flowCode) {
        flowInfoDao.moveToRecycleBin(flowCode);
    }

    @Override
    @Transactional
    public void recoverFromRecycleBin(String flowCode) {
        flowInfoDao.recoverFromRecycleBin(flowCode);
    }

    @Override
    public void deleteFromRecycleBin(String applicationId, Set<String> flowCodes) {
        if(flowCodes != null && !flowCodes.isEmpty()){
            for(String flowCode : flowCodes){
                this.flowInfoDao.deleteFlowByCode(applicationId, flowCode);
            }
        }
    }

    /**
     * 例举所有节点操作类别
     */
    @Override
    public Map<String, String> listAllOptType() {
        Map<String, String> optType = new HashMap<>();
        optType.put("A", I18nSupport.getMessage("workflow.opt.type.A"));
        optType.put("B", I18nSupport.getMessage("workflow.opt.type.B"));
        optType.put("C", I18nSupport.getMessage("workflow.opt.type.C"));
        optType.put("D", I18nSupport.getMessage("workflow.opt.type.D"));
        optType.put("S", I18nSupport.getMessage("workflow.opt.type.S"));
        //optType.put("E", "哑元");
        return optType;
    }

    /**
     * 例举所有节点类别
     * A:开始 B:首节点 C:一般 D:分支 E:汇聚 F结束
     */
    @Override
    public Map<String, String> listAllNoteType() {
        Map<String, String> nodeType = new HashMap<>();
        nodeType.put("A", I18nSupport.getMessage("workflow.node.type.A"));
        //nodeType.put("B", "首节点");
        nodeType.put("C", I18nSupport.getMessage("workflow.node.type.C"));
        nodeType.put("R", I18nSupport.getMessage("workflow.node.type.R"));
        //nodeType.put("E", "汇聚 ");
        nodeType.put("F", I18nSupport.getMessage("workflow.node.type.F"));
        return nodeType;
    }

    /**
     * 列举所有角色类别
     */
    @Override
    public Map<String, String> listRoleType() {
        Map<String, String> roleTypes = new HashMap<>();
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_GW, I18nSupport.getMessage("workflow.role.type.gw"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_XZ, I18nSupport.getMessage("workflow.role.type.xz"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_ITEM, I18nSupport.getMessage("workflow.role.type.bj"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_SYSTEM, I18nSupport.getMessage("workflow.role.type.ro"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_ENGINE, I18nSupport.getMessage("workflow.role.type.en"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_ENGINE_FORMULA, I18nSupport.getMessage("workflow.role.type.sf"));
        // roleTypes.put("sp", "审批角色(烽火)");
        return roleTypes;
    }

    /**
     * 列举所有角色
     */
    @Override
    public Map<String, Map<String, String>> listAllRole(String topUnit) {
        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(topUnit);
        Map<String, Map<String, String>> roleList = new HashMap<>();
        roleList.put(SysUserFilterEngine.ROLE_TYPE_GW /*"gw"*/, context.listAllStation());
        roleList.put(SysUserFilterEngine.ROLE_TYPE_XZ /*"xz"*/, context.listAllRank());
        //roleList.put(SysUserFilterEngine.ROLE_TYPE_ITEM /*"bj"*/, context.listAllProjectRole());
        //roleList.put(SysUserFilterEngine.ROLE_TYPE_SYSTEM /*"ro"*/, context.listAllSystemRole());
        roleList.put(SysUserFilterEngine.ROLE_TYPE_ENGINE_FORMULA /*"sf"*/, roleFormulaDao.listRoleFormulaMap(topUnit));
        return roleList;
    }

    /**
     * @param stype 角色类别
     * @return 角色名称和类别对应列表
     */
    @Override
    public Map<String, String> listRoleByType(String stype, String topUnit) {

        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(topUnit);
        if (SysUserFilterEngine.ROLE_TYPE_GW.equalsIgnoreCase(stype)) {
            return context.listAllStation();
        } else if (SysUserFilterEngine.ROLE_TYPE_XZ.equalsIgnoreCase(stype)) {
            return context.listAllRank();
        } /*else if(SysUserFilterEngine.ROLE_TYPE_ITEM.equalsIgnoreCase(stype)){
            return flowRoleDao.
        } else if (SysUserFilterEngine.ROLE_TYPE_SYSTEM.equalsIgnoreCase(stype)) {
            return context.listAllSystemRole();
        } */ else if (SysUserFilterEngine.ROLE_TYPE_ENGINE_FORMULA.equalsIgnoreCase(stype)) {
            return roleFormulaDao.listRoleFormulaMap(topUnit);
        } else {
            return null;
        }
    }

    /**
     * @return 内置的流程结构表达式
     */
    @Override
    public Map<String, String> listInsideUnitExp() {
        Map<String, String> optType = new HashMap<>();
        optType.put("D(P)", I18nSupport.getMessage("workflow.unit.expr.dp"));
        optType.put("D(F)", I18nSupport.getMessage("workflow.unit.expr.df"));
        optType.put("D(C)", I18nSupport.getMessage("workflow.unit.expr.dc"));
        optType.put("D(cursor)", I18nSupport.getMessage("workflow.unit.expr.cursor"));
        optType.put("S(D(L),D(U))", I18nSupport.getMessage("workflow.unit.expr.sdldu"));
        return optType;
    }

    @Override
    @Transactional
    public String copyWorkFlow(Map<String, Object> parameters) {
        String flowCode = MapUtils.getString(parameters, "flowCode");
        Integer version = MapUtils.getInteger(parameters, "version", 0);
        String flowName = MapUtils.getString(parameters, "flowName");
        FlowInfo flowInfo = flowInfoDao.getFlowDefineById(flowCode, version);
        if (null == flowInfo){
            //入参有误
            return null;
        }
        flowInfo.setFlowCode(UuidOpt.getUuidAsString32());
        flowInfo.setFlowVersion(0);
        flowInfo.setFlowName(flowName);
        flowInfo.setSourceId(flowInfo.getFlowCode());
        flowInfoDao.saveNewObject(flowInfo);
        return flowInfo.getFlowCode();
    }
}
