package net.locode.platform.workflow.po;

import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringRegularOpt;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.ImmutableTriple;
import org.apache.commons.lang3.tuple.Triple;

import java.util.*;

@Data
@Entity
@Table(name = "f_flow_instance")
@Schema(title = "流程实例")
public class FlowInstance {

    @Id
    @Column(name = "FLOW_INST_ID")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    @Schema(title = "流程实例代码")
    private String flowInstId;

    @Column(name = "flow_version")
    @Schema(title = "版本")
    private Integer flowVersion;

    @Column(name = "FLOW_CODE")
    @Schema(title = "流程代码")
    private String flowCode;

    @Column(name = "FLOW_Opt_Name")
    @Schema(title = "流程业务名称-标题", description = "用于待办显示")
    private String flowOptName;

    @Column(name = "FLOW_Opt_ID")
    @Schema(title = "流程业务主键")
    private String flowOptId;

    @Column(name = "FLOW_Opt_Tag")
    @Schema(title = "流程业务标签", description = "流程业务标签，用于待办过滤")
    private String flowOptTag;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "last_updator")
    @Schema(title = "更新人", description = "从8位修改为32位")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    /**
     * 流程状态
     * N 正常  C 完成  P 暂停 挂起  F 强行结束、应主流程回退而结束
     */
    public static final String FLOW_STATE_NORMAL = "N";
    public static final String FLOW_STATE_COMPLETE = "C";
    public static final String FLOW_STATE_FORCE = "F";
    public static final String FLOW_STATE_PAUSE = "P";
    @Column(name = "INST_STATE")
    @Schema(title = "实例状态", description = "N-正常运行中 C-已完成 P-暂停/挂起 F-强行结束")
    private String instState;

    @Column(name = "IS_SUB_INST")
    @Schema(title = "是否是子实例")
    private Boolean isSubInst;

    @Column(name = "PRE_INST_ID")
    @Schema(title = "父实例代码")
    private String preInstId;

    @Column(name = "PRE_NODE_INST_ID")
    @Schema(title = "父实例节点代码")
    private String preNodeInstId;

    @Column(name = "UNIT_CODE")
    @Schema(title = "所属机构代码")
    private String unitCode;

    @Column(name = "USER_CODE")
    @Schema(title = "用户代码-发起人")
    private String userCode;

    @Column(name = "FLOW_GROUP_ID")
    @Schema(title = "流程分组id - 保留")
    private String flowGroupId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "应用ID")
    private String applicationId;

    @Column(name = "MODULE_ID")
    @Schema(title = "模块ID")
    private String moduleId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "租户代码")
    private String topUnit;

    @Column(name = "TIMER_STATUS")
    @Schema(title = "计时状态", description = "F-不计时(默认) T-计时中 P-计时暂停 W-已预警 E-已逾期处理 N-未开始 S-同步节点")
    private String timerStatus;

    /** 归档标记：0=在档（默认），1=已归档（常规查询默认排除，includeArchived 开关可查）——可靠性 R-D2 */
    @Column(name = "ARCHIVED")
    @Schema(title = "归档标记")
    private String archived;

    @Column(name = "warning_time")
    @Schema(title = "预警时间")
    private Date warningTime;

    @Column(name = "deadline_time")
    @Schema(title = "最后期限时间")
    private Date deadlineTime;

    @Column(name = "pause_time")
    @Schema(title = "计时暂停时间")
    private Date pauseTime;

    @OneToMany(cascade = CascadeType.ALL, fetch = FetchType.LAZY, targetEntity = NodeInstance.class)
    @JoinColumn(name = "flowInstId")
    @JSONField(serialize = false)
    @Schema(title = "流程节点实例列表", description = "该流程实例包含的所有节点实例")
    private List<NodeInstance> flowNodeInstances;

    @OneToMany(cascade = CascadeType.ALL, fetch = FetchType.LAZY, targetEntity = FlowStage.class)
    @JoinColumn(name = "flowInstId")
    @JSONField(serialize = false)
    @Schema(title = "流程阶段列表", description = "该流程实例的各个阶段信息")
    private List<FlowStage> flowStages;

    @Transient
    @Schema(title = "业务名称", description = "流程关联的业务对象名称")
    private String optName;

    @Transient
    @Schema(title = "流程名称", description = "流程定义的名称")
    private String flowName;

    @Transient
    @Schema(title = "当前步骤", description = "流程当前所处的步骤或节点")
    private String curStep;

    /**
     * default constructor
     */
    public FlowInstance() {
        this.timerStatus = "F";
        this.flowNodeInstances = null;
        this.isSubInst = false;
    }

    /**
     * minimal constructor
     */
    public FlowInstance(String wfinstid, Date createtime) {
        this.timerStatus = "F";
        this.flowInstId = wfinstid;
        this.createTime = createtime;
        this.isSubInst = false;
        this.flowNodeInstances = null;
    }

    public boolean checkIsInRunning() {
        return Strings.CS.equalsAny(this.getInstState(), "N", "M");
    }

    @JSONField
    public List<NodeInstance> getActiveNodeInstances() {
        List<NodeInstance> nodeInstSet = new ArrayList<>();
        if (this.flowNodeInstances == null)
            return nodeInstSet;
        for (NodeInstance nodeInst : flowNodeInstances)
            if ("N".equals(nodeInst.getNodeState())
                || "R".equals(nodeInst.getNodeState())
                || "W".equals(nodeInst.getNodeState()))
                nodeInstSet.add(nodeInst);
        return nodeInstSet;
    }

    public int fetchTheMaxMultiNodeTokenInd(String nodeId) {
        if(this.flowNodeInstances==null){
            return 0;
        }
        int maxToken = -1;
        for(NodeInstance inst : this.flowNodeInstances){
            if(Strings.CS.equals(nodeId, inst.getNodeId())){
                int dotPos = inst.getRunToken().lastIndexOf('.');
                if(dotPos > 0){
                    String ind = inst.getRunToken().substring(dotPos+1);
                    if(StringRegularOpt.isDigit(ind)){
                        int loopInd = NumberBaseOpt.parseInteger(ind, -1);
                        if(loopInd > maxToken){
                            maxToken = loopInd;
                        }
                    }
                }
            }
        }
        return maxToken;
    }

    public List<NodeInstance> getFlowNodeInstances() {
        if (this.flowNodeInstances == null) {
            this.flowNodeInstances = new ArrayList<>();
            return this.flowNodeInstances;
        }

        this.flowNodeInstances.sort(Comparator.comparing(NodeInstance::getCreateTime));
        return this.flowNodeInstances;
    }

    public void addNodeInstance(NodeInstance wfNodeInstance) {
        if (this.flowNodeInstances == null)
            this.flowNodeInstances = new ArrayList<>();
        this.flowNodeInstances.add(wfNodeInstance);
    }

    public void removeNodeInstance(NodeInstance wfNodeInstance) {
        if (this.flowNodeInstances == null)
            return;
        this.flowNodeInstances.remove(wfNodeInstance);
    }

    public NodeInstance newNodeInstance() {
        NodeInstance res = new NodeInstance();
        res.setFlowInstId(this.getFlowInstId());
        return res;
    }

    public NodeInstance getNodeInstanceById(String nodeInstId) {
        if (this.flowNodeInstances == null)
            return null;

        for (NodeInstance nodeInst : flowNodeInstances)
            if (nodeInst.getNodeInstId().equals(nodeInstId))
                return nodeInst;

        return null;
    }

    public NodeInstance fetchFirstNodeInstance() {
        if (this.flowNodeInstances == null)
            return null;
        NodeInstance firstNode = null;
        for (NodeInstance nodeInst : flowNodeInstances) {
            if (nodeInst.getPrevNodeInstId() == null) {
                firstNode = nodeInst;
                break;
            }
        }
        return firstNode;
    }

    public List<NodeInstance> getSameLevelNodeInstances(String nodeInstId) {
        NodeInstance nodeInst = this.getNodeInstanceById(nodeInstId);
        if (nodeInst == null)
            return null;
        List<NodeInstance> nodes = new ArrayList<>();
        String thisToken = nodeInst.getRunToken();
        do {
            if (thisToken == null || thisToken.equals(nodeInst.getRunToken()))
                nodes.add(nodeInst);
            nodeInst = getNodeInstanceById(nodeInst.getPrevNodeInstId());
        } while (nodeInst != null);
        return nodes;
    }

    public List<NodeInstance> getRunTraceNodeInstances(String nodeInstId) {
        NodeInstance nodeInst = this.getNodeInstanceById(nodeInstId);
        if (nodeInst == null)
            return null;
        List<NodeInstance> nodes = new ArrayList<NodeInstance>();
        //String thisToken  = nodeInst.getRunToken();
        do {
            //if(thisToken==null || thisToken.equals(nodeInst.getRunToken()))
            nodes.add(nodeInst);
            nodeInst = getNodeInstanceById(nodeInst.getPrevNodeInstId());
        } while (nodeInst != null);
        return nodes;
    }

    /**
     * 获取相同Token的最新节点所属机构
     *
     * @param nodeInst  节点
     * param thisToken 令牌
     * @return NodeInstance 实例
     */
    public NodeInstance getNearestOptNode(NodeInstance nodeInst) {
        NodeInstance curNode = nodeInst;
        while (curNode != null) {
            //String prevToken = curNode.getRunToken();
            if(StringUtils.isNotBlank(curNode.getUserCode()))
            /*if (thisToken == null || prevToken == null
                || thisToken.equals(prevToken)
                || thisToken.startsWith(prevToken + '.'))*/
                return curNode;
            if (curNode.getPrevNodeInstId() == null)
                return null;
            curNode = this.getNodeInstanceById(curNode.getPrevNodeInstId());
        }
        return null;
    }

    /**
     * 检查是否有未提交的前置节点
     *
     * @param nodeInstId 节点实例ID
     * @return int
     */
    public int checkNotCommitPreNodes(String nodeInstId) {
        int notCommit = 0;
        for (NodeInstance nodeInst : flowNodeInstances) {
            if (nodeInst.getNodeState().equals("N") && //没有提交
                nodeInst.getRunToken().endsWith(NodeInstance.RUN_TOKEN_INSERT) && //临时节点
                nodeInst.getPrevNodeInstId().equals(nodeInstId)) //前节点ID
                notCommit++;
        }
        return notCommit;
    }

    /**
     * 获得流程中同一个节点的所有节点实例，
     *
     * @param nodeId 节点ID
     * @return List NodeInstance
     */
    public List<NodeInstance> getAllNodeInstancesByNodeid(String nodeId) {
        List<NodeInstance> sameNodes = new ArrayList<NodeInstance>();
        if (this.flowNodeInstances == null)
            return sameNodes;

        for (NodeInstance ni : flowNodeInstances)
            if (ni.getNodeId().equals(nodeId))
                sameNodes.add(ni);

        return sameNodes;
    }

    public List<NodeInstance> findSameNodeInsts(NodeInstance nodeInst) {
        List<NodeInstance> sameNodes = new ArrayList<NodeInstance>();
        if (nodeInst == null || this.flowNodeInstances == null)
            return sameNodes;
        String nodeId = nodeInst.getNodeId();
        String thisNodeInstId = nodeInst.getNodeInstId();
        String runToken = nodeInst.getRunToken();
        for (NodeInstance ni : flowNodeInstances)
            if (ni.getNodeId().equals(nodeId) && !ni.getNodeInstId().equals(thisNodeInstId)
                && (runToken == null || ni.getRunToken() == null || runToken.equals(ni.getRunToken())
                || runToken.startsWith(ni.getRunToken() + ".") || ni.getRunToken().startsWith(runToken + ".")))
                sameNodes.add(ni);

        return sameNodes;
    }

    /**
     * 查找在同一条运行路径上的相同节点
     */
    public NodeInstance findLastCompletedNodeInst(String nodeId, NodeInstance nodeInst) {
        if (this.flowNodeInstances == null)
            return null;

        NodeInstance sameInst = null;
        String runToken = null;
        if (nodeInst != null) {
            runToken = nodeInst.getRunToken();
        }
        for (NodeInstance ni : flowNodeInstances)
            if (ni.getNodeId().equals(nodeId) && NodeInstance.NODE_STATE_COMPLETE.equals(ni.getNodeState())
                && (runToken == null || runToken.equals(ni.getRunToken()))) {
                if (sameInst == null || sameInst.getCreateTime().before(ni.getCreateTime()))//大小于
                    sameInst = ni;
            }
        return sameInst;
    }

    /**
     * 查找在同一条运行路径上的相同节点
     */
    public NodeInstance findLastSameNodeInst(String nodeId, NodeInstance nodeInst, String thisNodeInstId) {
        if (this.flowNodeInstances == null)
            return null;

        NodeInstance sameInst = null;
        String runToken = null;
        if (nodeInst != null) {
            runToken = nodeInst.getRunToken();
        }
        for (NodeInstance ni : flowNodeInstances)
            if (ni.getNodeId().equals(nodeId) && !ni.getNodeInstId().equals(thisNodeInstId)
                && (runToken == null || ni.getRunToken() == null || runToken.equals(ni.getRunToken())
                || runToken.startsWith(ni.getRunToken() + ".") || ni.getRunToken().startsWith(runToken + "."))) {
                if (sameInst == null || sameInst.getCreateTime().before(ni.getCreateTime()))//大小于
                    sameInst = ni;
            }
        return sameInst;
    }

    public Set<NodeInstance> findSubNodeInstByToken(String token) {
        Set<NodeInstance> sameNodes = new HashSet<>();
        if (this.flowNodeInstances == null)
            return sameNodes;
        for (NodeInstance nodeInst : flowNodeInstances) {
            String thisToken = nodeInst.getRunToken();
            if (thisToken != null && thisToken.startsWith(token + '.'))
                sameNodes.add(nodeInst);
        }
        return sameNodes;
    }

    /**
     * 找到所有的活动的分支节点
     *
     * @param token 令牌
     * @return Set NodeInstance
     */
    public Set<NodeInstance> findActiveSubNodeInstByToken(String token) {
        Set<NodeInstance> sameNodes = new HashSet<NodeInstance>();
        if (this.flowNodeInstances == null)
            return sameNodes;
        for (NodeInstance nodeInst : flowNodeInstances) {
            String thisToken = nodeInst.getRunToken();
            if (thisToken != null && thisToken.startsWith(token + '.') &&
                nodeInst.checkIsNotCompleted()) {
                sameNodes.add(nodeInst);
            }
        }
        return sameNodes;
    }

    /**
     * 找到所有的活动的分支节点，包括游离节点和临时插入节点
     *
     * @param token 令牌
     * @return Set NodeInstance
     */
    public Set<NodeInstance> findAllActiveSubNodeInstByToken(String token) {
        Set<NodeInstance> sameNodes = new HashSet<>();
        if (this.flowNodeInstances == null)
            return sameNodes;
        for (NodeInstance nodeInst : flowNodeInstances) {
            String thisToken = nodeInst.getTrunkToken();
            if (thisToken != null && thisToken.startsWith(token + '.')
                && nodeInst.checkIsNotCompleted()) {
                sameNodes.add(nodeInst);
            }
        }
        return sameNodes;
    }



    /**
     * 找到汇聚节点所有已经提交的子节点
     * （preNodeInst不为null时，视正在提交中的节点为已办理节点）
     *
     * @param token 令牌
     * @param preNodeInst 汇聚节点的父节点实例
     * @return Triple Integer, Integer, Set String
     */
    public Triple<Integer, Integer, Set<String>> calcSubmitSubNodeTokensByToken(String token, NodeInstance preNodeInst) {
        Set<String> notSubmitNodeIds = new HashSet<>();

        if (token == null || this.flowNodeInstances == null)
            return new ImmutableTriple<>(0, 0, notSubmitNodeIds);

        Map<String, Boolean> tokenSubmitState = new HashMap<>();
        Date nodeBeginTime = this.getCreateTime(); //节点创建时间
        for (NodeInstance nodeInst : flowNodeInstances) { // 找到并行 或者 多实例 节点的 启动时间
            String thisToken = nodeInst.getTrunkToken();
            if (thisToken != null && (thisToken.equals(token) || token.startsWith(thisToken + '.'))
                 && nodeInst.getCreateTime().after(nodeBeginTime)){
                nodeBeginTime = nodeInst.getCreateTime();
            }
        }

        int subG = NodeInstance.calcTokenGeneration(token) + 1;
        int subTokenBeginPos = token.length();
        for (NodeInstance nodeInst : flowNodeInstances) {
            String thisToken = nodeInst.getTrunkToken();
            if (thisToken != null && thisToken.startsWith(token + '.') &&
                nodeInst.getCreateTime().compareTo(nodeBeginTime) >= 0 &&
                thisToken.indexOf("R", subTokenBeginPos) < 0) { // 排除游离节点
                String subNodeToken = NodeInstance.truncTokenGeneration(thisToken, subG);
                if(nodeInst.checkIsNotCompleted() &&
                     ! nodeInst.getNodeInstId().equals(preNodeInst.getNodeInstId())){
                    notSubmitNodeIds.add(nodeInst.getNodeId());
                    tokenSubmitState.put(subNodeToken, false);// 标记为 未提交
                } else {
                    if(! tokenSubmitState.containsKey(subNodeToken)){
                        tokenSubmitState.put(subNodeToken, true);// 标记为 已提交
                    }
                }
            }
        }

        int notSubmitSum = 0, submitSum = 0;
        for (Boolean submit: tokenSubmitState.values()) {
            if(submit)
                submitSum ++;
            else
                notSubmitSum ++;
        }

        return new ImmutableTriple<>(notSubmitSum, submitSum, notSubmitNodeIds);
    }

    public NodeInstance getPareNodeInst(String thisNodeInstId) {
        NodeInstance nodeInst = getNodeInstanceById(thisNodeInstId);
        if (nodeInst == null)
            return null;
        String thisToken = nodeInst.getRunToken();

        NodeInstance pareNode = null;
        for (NodeInstance ni : flowNodeInstances) {
            //一开始写的是String tempToken = ni.getTrunkToken(); 不太明白
            String tempToken = ni.getRunToken();
            if (thisToken.equals(tempToken) && "C".equals(ni.getNodeState())
                && ni.getCreateTime().before(nodeInst.getCreateTime())) {//大小于
                if (pareNode == null || pareNode.getCreateTime().before(ni.getCreateTime()))//大小于
                    pareNode = ni;
            }
        }
        return pareNode;
    }


    public void replaceFlowNodeInstances(List<NodeInstance> wfNodeInstances) {
        List<NodeInstance> newObjs = new ArrayList<NodeInstance>();
        for (NodeInstance p : wfNodeInstances) {
            if (p == null)
                continue;
            NodeInstance newdt = newNodeInstance();
            newdt.copyNotNullProperty(p);
            newObjs.add(newdt);
        }
        //delete
        boolean found = false;
        Set<NodeInstance> oldObjs = new HashSet<>(getFlowNodeInstances());
        for (NodeInstance odt : oldObjs) {
            found = false;
            for (NodeInstance newdt : newObjs) {
                if (odt.getNodeInstId().equals(newdt.getNodeInstId())) {
                    found = true;
                    break;
                }
            }
            if (!found)
                removeNodeInstance(odt);
        }
        oldObjs.clear();
        //insert
        for (NodeInstance newdt : newObjs) {
            found = false;
            for (NodeInstance odt : getFlowNodeInstances()) {
                if (odt.getNodeInstId().equals(newdt.getNodeInstId())) {
                    odt.copy(newdt);
                    found = true;
                    break;
                }
            }
            if (!found)
                addNodeInstance(newdt);
        }
    }

    public List<FlowStage> getFlowStages() {
        if (this.flowStages == null)
            this.flowStages = new ArrayList<>();
        return this.flowStages;
    }

    public void addFlowStages(FlowStage wfFlowStage) {
        if (this.flowStages == null)
            this.flowStages = new ArrayList<>();
        this.flowStages.add(wfFlowStage);
    }

    public void removeFlowStages(FlowStage wfFlowStage) {
        if (this.flowStages == null)
            return;
        this.flowStages.remove(wfFlowStage);
    }

    public FlowStage newFlowStages() {
        FlowStage res = new FlowStage();
        res.setFlowInstId(this.getFlowInstId());
        return res;
    }

    public FlowStage getFlowStageByCode(String stageCode) {
        if (this.flowStages == null)
            return null;

        for (FlowStage stageInst : this.flowStages)
            if (stageInst.getStageCode().equals(stageCode))
                return stageInst;
        return null;
    }

    public void copy(FlowInstance other) {
        this.setFlowInstId(other.getFlowInstId());
        this.setFlowVersion(other.getFlowVersion());
        this.setFlowCode(other.getFlowCode());
        this.flowOptName = other.getFlowOptName();
        this.flowOptTag = other.getFlowOptTag();
        this.createTime = other.getCreateTime();
        this.instState = other.getInstState();
        this.isSubInst = other.getIsSubInst();
        this.preInstId = other.getPreInstId();
        this.preNodeInstId = other.getPreNodeInstId();

        this.setUnitCode(other.getUnitCode());
        this.userCode = other.getUserCode();
        this.applicationId = other.getApplicationId();
        this.moduleId = other.getModuleId();
        this.timerStatus = other.getTimerStatus();
        this.deadlineTime = other.getDeadlineTime();
        this.pauseTime = other.getPauseTime();
        this.flowNodeInstances = other.getFlowNodeInstances();
        this.lastUpdateTime = other.getLastUpdateTime();
        this.lastUpdator = other.getLastUpdator();
    }

    public void copyNotNullProperty(FlowInstance other) {
        if (other.getFlowInstId() != null)
            this.setFlowInstId(other.getFlowInstId());
        if (other.getFlowVersion() != null)
            this.setFlowVersion(other.getFlowVersion());
        if (other.getFlowCode() != null)
            this.setFlowCode(other.getFlowCode());
        if (other.getFlowOptName() != null)
            this.flowOptName = other.getFlowOptName();
        if (other.getFlowOptTag() != null)
            this.flowOptTag = other.getFlowOptTag();
        if (other.getApplicationId() != null)
            this.applicationId = other.getApplicationId();
        if (other.getModuleId() != null)
            this.moduleId = other.getModuleId();
        if (other.getCreateTime() != null)
            this.createTime = other.getCreateTime();
        if (other.getInstState() != null)
            this.instState = other.getInstState();
        if (other.getIsSubInst() != null)
            this.isSubInst = other.getIsSubInst();
        if (other.getPreInstId() != null)
            this.preInstId = other.getPreInstId();
        if (other.getPreNodeInstId() != null)
            this.preNodeInstId = other.getPreNodeInstId();
        if (other.getUnitCode() != null)
            this.setUnitCode(other.getUnitCode());
        if (other.getUserCode() != null)
            this.userCode = other.getUserCode();
        if (other.getTimerStatus() != null)
            this.timerStatus = other.getTimerStatus();
        if (other.getDeadlineTime() != null)
            this.deadlineTime = other.getDeadlineTime();
        if (other.getPauseTime() != null)
            this.pauseTime = other.getPauseTime();
        if (other.getLastUpdateTime() != null)
            this.lastUpdateTime = other.getLastUpdateTime();
        if (other.getLastUpdator() != null)
            this.lastUpdator = other.getLastUpdator();
        this.replaceFlowNodeInstances(other.getFlowNodeInstances());
    }

    public void clearProperties() {
        //this.wfinstid= null;
        this.setFlowVersion(null);
        this.setFlowCode(null);
        this.flowOptName = null;
        this.flowOptTag = null;
        this.createTime = null;
        this.instState = null;
        this.isSubInst = null;
        this.preInstId = null;
        this.preNodeInstId = null;
        this.setUnitCode(null);
        this.userCode = null;
        this.timerStatus = null;
        this.deadlineTime = null;
        this.pauseTime = null;
        this.flowNodeInstances = null;
        this.lastUpdateTime = null;
        this.lastUpdator = null;
    }
}
