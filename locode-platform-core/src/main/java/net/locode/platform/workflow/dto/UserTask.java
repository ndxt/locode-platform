package net.locode.platform.workflow.dto;

import lombok.Data;
import net.locode.platform.framework.dictionary.DictionaryMap;

import java.util.Date;

/**
 * create by scaffold
 * @author codefan@hotmail.com
 */
@Data
public class UserTask  {
    private String nodeInstId;

    @DictionaryMap(value="unitCode", fieldName="unitName")
    private String unitCode;

    @DictionaryMap(value="userCode", fieldName="userName")
    private String userCode;

    private String flowInstId;
    private String taskAssigned;
    private String authDesc;
    private String flowOptName;
    private String flowOptTag;

    @DictionaryMap(value="flowCode", fieldName="flowName")
    private String flowCode;
    private String flowVersion;
    private String nodeCode;
    private String nodeName;
    private String nodeType;

    /**NODE_TYPE == NODE_TYPE_OPT
     * A: 指定到人 唯一执行人 B: 动态分配 C: 多人操作（已废弃）
        * */
    private String nodeOptType;
    private String stageCode;
    private String instState;
    private String applicationId;

    /**
     * 已办任务查询（listUserCompletedTask）返回：该流程已提交节点实例的业务标签聚合
     * （逗号分隔，如 "agree,reject"）——审批结果徽标数据；待办查询中无此列（为 null）。
     */
    private String nodeOptTag;

    /**
     * 已办任务查询返回：该流程已提交节点实例的业务描述/审批意见聚合（逗号分隔）；待办查询为 null。
     */
    private String nodeOptDesc;

    private String modelId;

    private String moduleId;
    private String optApiId;
    private String optParam;

    @DictionaryMap(value="userCode", fieldName="grantorName")
    private String grantor;
    private String roleType;
    private String roleCode;
    private Date createTime;
    private String expireOpt;
    private Date lastUpdateTime;

    @DictionaryMap(value="userCode", fieldName="lastUpdateUserName")
    private String lastUpdateUser;

    @DictionaryMap(value="userCode", fieldName="creatorName")
    private String creatorCode;

    private String promiseTime;
    private Date nodeExpireTime;
    private Date flowExpireTime;
    private Date nodeWarningTime;
    private Date flowWarningTime;
    private Date flowCreateTime;

    private String prevNodeInstId;
    private String runToken;
    private String preInstId;

    /**
     * 节点定义 ID（增强批 E-3，待办投影补列 b.NODE_ID）：审批组进度按
     * （流程实例 + 节点定义）聚合需要它；已办流程级行无此列。
     */
    private String nodeId;

    /**
     * 审批模式（增强批 E-3）：节点带 approve 规则时为 S/O/W/L/F，否则 null——
     * 待办列表据此渲染审批徽标（如"会签"），无需前端解析 optParam JSON。
     * 已办流程级行为该流程审批节点模式的合并（多环节逗号分隔）。
     */
    private String approveMode;

    /**
     * 审批组进度计数（增强批 E-3，与 ApproveSupport 同口径：F/B 关闭态不计）——
     * 待办行为该节点当前审批组的 agree/reject/pending 数（"会签 2/3"徽标数据）；
     * 已办流程级行为该流程全部审批环节的合计。非审批节点/无审批环节的流程为 null。
     */
    private Integer approveAgreeCount;
    private Integer approveRejectCount;
    private Integer approvePendingCount;

    // Constructors
    /** default constructor */
    public UserTask() {
    }

    public void copy(UserTask other) {
        this.nodeInstId = other.getNodeInstId();
        this.unitCode = other.getUnitCode();
        this.userCode = other.getUserCode();

        this.flowInstId = other.getFlowInstId();
        this.authDesc = other.getAuthDesc();
        this.flowOptName = other.getFlowOptName();
        this.flowOptTag = other.getFlowOptTag();
        this.flowCode = other.getFlowCode();
        this.flowVersion  = other.getFlowVersion();
        this.nodeCode = other.getNodeCode();
        this.nodeName = other.getNodeName();
        this.nodeType = other.getNodeType();
        this.nodeOptType = other.getNodeOptType();
        this.optParam = other.getOptParam();
        this.optApiId = other.getOptApiId();

        this.createTime = other.getCreateTime();
        this.expireOpt = other.getExpireOpt();
        this.modelId = other.getModuleId();
        this.lastUpdateTime = other.getLastUpdateTime();

        this.lastUpdateUser = other.getLastUpdateUser();
        this.grantor = other.getGrantor();
        this.roleType = other.getRoleType();
        this.roleCode = other.getRoleCode();
        this.instState = other.getInstState();
        this.applicationId = other.getApplicationId();
        this.moduleId = other.getModuleId();
        this.stageCode = other.getStageCode();

        this.creatorCode = other.getCreatorCode();
        this.promiseTime = other.getPromiseTime();
        this.nodeExpireTime = other.getNodeExpireTime();
        this.flowExpireTime = other.getFlowExpireTime();
        this.nodeWarningTime = other.getNodeExpireTime();
        this.flowWarningTime = other.getFlowExpireTime();
        this.flowCreateTime = other.getFlowCreateTime();
        this.prevNodeInstId = other.getPrevNodeInstId();
        this.runToken = other.getRunToken();
        this.nodeId = other.getNodeId();
        this.preInstId = other.getPreInstId();
    }

}
