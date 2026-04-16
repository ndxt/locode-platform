package net.locode.platform.workflow.po;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Data;
import lombok.Getter;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

@Data
@Entity
@Table(name = "f_flow_define")
@Schema(title = "流程定义，flowVersion=0 为草稿（开发环境），flowVersion>0为正式版本，运行环境，默认启动版本号最大的流程 ")
public class FlowInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_CODE")
    @Schema(title = "流程代码")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String flowCode;

    @Id
    @Column(name = "flow_version")
    @Schema(title = "版本")
    private Integer flowVersion;

    @Column(name = "FLOW_NAME")
    @Schema(title = "流程名称")
    private String flowName;

    public static final String FLOW_CLASS_REGULAR = "R"; // regular 基于规则
    public static final String FLOW_CLASS_FREE = "F"; //free 自由流程
    @Column(name = "FLOW_CLASS")
    @Schema(title = "流程类别", description = "R-基于规则的常规流程 F-自由流程")
    private String flowClass;

    @Column(name = "FLOW_Publish_TIME")
    @Schema(title = "流程发布时间")
    private Date flowPublishTime;

    // A 草稿 B 正常 C 过期 D 禁用  E 已发布
    public static final String FLOW_STATE_DRAFT = "A";
    public static final String FLOW_STATE_NORMAL = "B";
    public static final String FLOW_STATE_INVALID = "C";
    public static final String FLOW_STATE_FORBIDDEN = "D";
    public static final String FLOW_STATE_PUBLISHED = "E";
    @Column(name = "FLOW_STATE")
    @Schema(title = "流程状态", description = "A-草稿 B-正常启用 C-已过期 D-禁用 E-已发布")
    private String flowState;

    @Column(name = "IS_DELETED")
    @Schema(title = "是否逻辑删除，T：删除，F：启用（默认）", description = "是否逻辑删除，T：禁用，F：启用（默认）")
    @Getter(AccessLevel.NONE)
    private Boolean deleted;

    @Column(name = "FLOW_JSON_DESC")
    @Schema(title = "流程图描述json")
    private JSONObject flowJsonDesc;

    @Column(name = "Time_Limit")
    @Schema(title = "时间限制")
    private String timeLimit;

    @Column(name = "Expire_Opt")
    @Schema(title = "超时操作类别", description = "O-不处理 N-仅通知 X-挂起 E-终止流程 C-强制完成(失败则挂起) A-调用API")
    private String expireOpt;

    @Column(name = "EXPIRE_CALL_API")
    @Schema(title = "操作操作API")
    private String expireCallApi;

    @Column(name = "Warning_Param")
    @Schema(title = "预警参数")
    private String warningParam;

    @Column(name = "MODULE_ID")
    @Schema(title = "模块代码")
    private String moduleId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "关联应用")
    private String applicationId;

    @Column(name = "FIRST_NODE_ID")
    @Schema(title = "首节点ID")
    private String firstNodeId;

    @Column(name = "flow_tag")
    @Schema(title = "流程标签")
    private String flowTag;

    @Column(name = "FLOW_DESC")
    @Schema(title = "流程描述")
    private String flowDesc;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间", description = "最后更新时间")
    private Date lastUpdateTime;

    @Column(name = "SOURCE_ID")
    @Schema(title = "源头追踪ID-用于备份")
    private String sourceId;

    @OneToMany(cascade = CascadeType.ALL, fetch = FetchType.LAZY, targetEntity = NodeInfo.class)
    @JoinColumns({
            @JoinColumn(name = "flowCode", referencedColumnName = "flowCode"),
            @JoinColumn(name = "flowVersion", referencedColumnName = "flowVersion")
    })
    private List<NodeInfo> nodeList;// new ArrayList<WfNode>();

    @OneToMany(cascade = CascadeType.ALL, fetch = FetchType.LAZY, targetEntity = FlowTransition.class)
    @JoinColumns({
            @JoinColumn(name = "flowCode", referencedColumnName = "flowCode"),
            @JoinColumn(name = "flowVersion", referencedColumnName = "flowVersion")
    })
    private List<FlowTransition> transList;// new ArrayList<WfTransition>();

    public FlowInfo(){
        deleted = false;
    }

    public Boolean isDeleted() {
        return deleted;
    }

    public List<NodeInfo> getNodeList() {
        if (this.nodeList == null)
            this.nodeList = new ArrayList<>();
        return this.nodeList;
    }

    public List<NodeInfo> listNodesByNodeCode(String nodeCode) {
        List<NodeInfo> nodes = new ArrayList<>();
        if (nodeCode == null || nodeList == null)
            return nodes;
        for (NodeInfo node : nodeList) {
            if (nodeCode.equals(node.getNodeCode()))
                nodes.add(node);
        }
        return nodes;
    }

    public NodeInfo getFlowNodeById(String nodeId) {
        if (this.nodeList == null)
            return null;
        for (NodeInfo nd : nodeList)
            if (nd.getNodeId().equals(nodeId))
                return nd;
        return null;
    }

    public void setNodeList(List<NodeInfo> wfNodes) {
        if (wfNodes == null || wfNodes.isEmpty()) {
            this.nodeList = wfNodes;
            return;
        }
        for (NodeInfo nodeInfo : wfNodes) {
            addFlowNode(nodeInfo);
        }
        this.nodeList = wfNodes;
    }

    public void addFlowNode(NodeInfo wfNode) {
        if (this.nodeList == null)
            this.nodeList = new ArrayList<>();
        //wfNode.setFlowDefine(this);
        wfNode.setFlowCode(this.getFlowCode());
        wfNode.setFlowVersion(this.getFlowVersion());
        this.nodeList.add(wfNode);
    }

    public void removeFlowNode(NodeInfo wfNode) {
        if (this.nodeList == null)
            return;
        this.nodeList.remove(wfNode);
    }

    public NodeInfo newFlowNode() {
        NodeInfo res = new NodeInfo();
        res.setFlowDefine(this);
        return res;
    }

    public NodeInfo getFirstNode() {
        if (this.nodeList == null || StringUtils.isBlank(this.getFirstNodeId()))
            return null;
        return getFlowNodeById(this.getFirstNodeId());
    }

    public List<FlowTransition> getTransList() {
        if (this.transList == null)
            this.transList = new ArrayList<>();
        return this.transList;
    }

    public void addFlowTransition(FlowTransition wfTransition) {
        if (this.transList == null)
            this.transList = new ArrayList<>();
        //wfTransition.setFlowDefine(this);
        wfTransition.setFlowCode(this.getFlowCode());
        wfTransition.setFlowVersion(this.getFlowVersion());
        this.transList.add(wfTransition);
    }

    public void removeFlowTransition(FlowTransition wfTransition) {
        if (this.transList == null)
            return;
        this.transList.remove(wfTransition);
    }

    public FlowTransition newFlowTransition() {
        FlowTransition res = new FlowTransition();
        res.setFlowDefine(this);
        return res;
    }

    public void copy(FlowInfo other) {
        this.setFlowVersion(other.getFlowVersion());
        this.setFlowCode(other.getFlowCode());
        this.flowName = other.getFlowName();
        this.flowClass = other.getFlowClass();
        this.topUnit = other.getTopUnit();
        this.flowState = other.getFlowState();
        this.flowDesc = other.getFlowDesc();
        this.flowJsonDesc = other.getFlowJsonDesc();
        this.flowPublishTime = other.getFlowPublishTime();
        this.firstNodeId = other.getFirstNodeId();
        this.applicationId = other.getApplicationId();
        this.moduleId = other.getModuleId();
        this.timeLimit = other.getTimeLimit();
        this.expireOpt = other.getExpireOpt();
        this.expireCallApi = other.getExpireCallApi();
        //this.replaceFlowStages(other.getFlowStages());
    }

    public void copyNotNullProperty(FlowInfo other) {
        if (other.getFlowVersion() != null)
            this.setFlowVersion(other.getFlowVersion());
        if (other.getFlowCode() != null)
            this.setFlowCode(other.getFlowCode());
        if (other.getFlowName() != null)
            this.flowName = other.getFlowName();
        if (other.getFlowClass() != null)
            this.flowClass = other.getFlowClass();
        if (other.getFlowState() != null)
            this.flowState = other.getFlowState();
        if (other.getFlowDesc() != null)
            this.flowDesc = other.getFlowDesc();
        if (other.getFlowJsonDesc() != null)
            this.flowJsonDesc = other.getFlowJsonDesc();
        if (other.getFlowPublishTime() != null)
            this.flowPublishTime = other.getFlowPublishTime();
        if (other.getFirstNodeId() != null)
            this.firstNodeId = other.getFirstNodeId();
        if (other.getApplicationId() != null)
            this.applicationId = other.getApplicationId();
        if (other.getModuleId() != null)
            this.moduleId = other.getModuleId();
        if (other.getTimeLimit() != null)
            this.timeLimit = other.getTimeLimit();
        if (other.getExpireOpt() != null)
            this.expireOpt = other.getExpireOpt();
        if (other.getExpireCallApi() != null)
            this.expireCallApi = other.getExpireCallApi();
        if (other.getWarningParam()!=null)
            this.warningParam=other.getWarningParam();
        /*if(other.getFlowStages() !=null)
            this.replaceFlowStages(other.getFlowStages());*/
    }

    public void ifNullCopyProperty(FlowInfo other) {
        if (this.getFlowVersion() == null)
            this.setFlowVersion(other.getFlowVersion());
        if (this.getFlowCode() == null)
            this.setFlowCode(other.getFlowCode());
        if (this.getFlowName() == null)
            this.flowName = other.getFlowName();
        if (this.getFlowClass() == null)
            this.flowClass = other.getFlowClass();
        if (this.getFlowState() == null)
            this.flowState = other.getFlowState();
        if (this.getFlowDesc() == null)
            this.flowDesc = other.getFlowDesc();
        if (this.getFlowJsonDesc() == null)
            this.flowJsonDesc = other.getFlowJsonDesc();
        if (this.getFlowPublishTime() == null)
            this.flowPublishTime = other.getFlowPublishTime();
        if (this.getFirstNodeId() == null)
            this.firstNodeId = other.getFirstNodeId();
        if (this.getApplicationId() == null)
            this.applicationId = other.getApplicationId();
        if (this.getModuleId() == null)
            this.moduleId = other.getModuleId();
        if (this.getTimeLimit() == null)
            this.timeLimit = other.getTimeLimit();
        if (this.getExpireOpt() == null)
            this.expireOpt = other.getExpireOpt();
        if (this.getWarningParam()==null)
            this.warningParam=other.getWarningParam();
        /*if(null==this.getFlowStages())
            this.replaceFlowStages(other.getFlowStages());*/
    }

    public void clearProperties() {
        this.setFlowVersion(null);
        this.setFlowCode(null);
        this.flowName = null;
        this.flowClass = null;
        this.flowState = null;
        this.flowDesc = null;
        this.flowJsonDesc = null;
        this.flowPublishTime = null;
        this.applicationId = null;
        this.moduleId = null;
        this.firstNodeId = null;
        this.timeLimit = null;
        this.expireOpt = null;
        this.expireCallApi = null;
        this.warningParam=null;
    }
}
