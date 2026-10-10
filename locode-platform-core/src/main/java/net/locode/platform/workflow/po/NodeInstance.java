package net.locode.platform.workflow.po;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import net.locode.platform.framework.dictionary.DictionaryMap;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.util.Date;
import java.util.List;

@Data
@Entity
@Table(name = "f_flow_node_instance")
@Schema(title = "流程节点实例")
public class NodeInstance {

    @Id
    @Column(name = "NODE_INST_ID")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    @Schema(title = "节点实例ID")
    private String nodeInstId;

    @Column(name = "FLOW_INST_ID")
    @Schema(title = "流程实例ID")
    private String flowInstId;

    @Column(name = "NODE_ID")
    @Schema(title = "节点ID")
    private String nodeId;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间", description = "节点实例的创建时间")
    @ValueGenerator(strategy = GeneratorType.FUNCTION, value = "today()")
    private Date createTime;

    @Column(name = "START_TIME")
    @Schema(title = "开始时间")
    private Date startTime;

    @Column(name = "PREV_NODE_INST_ID")
    @Schema(title = "前一个节点实例ID")
    private String prevNodeInstId;

    public static final String NODE_STATE_NORMAL = "N";
    public static final String NODE_STATE_ROLLBACK = "B";
    public static final String NODE_STATE_COMPLETE = "C";
    public static final String NODE_STATE_FORCE = "F";
    public static final String NODE_STATE_WAITE_SUBPROCESS = "W";
    public static final String NODE_STATE_PAUSE = "P";
    public static final String NODE_STATE_SUSPEND = "S";
    public static final String NODE_STATE_SYNC = "T";
    /**
     * N 正常  B 已回退  C 完成  F 被强制结束 T 同步状态
     * P 暂停  W 等待子流程返回  S 等等前置节点（可能是多个）完成
     * T 同步节点，等待消息触发
     */
    @Column(name = "NODE_STATE")
    @Schema(title = "节点状态", description = "N-正常运行中 B-已回退 C-已完成 F-被强制结束 W-等待子流程返回 P-暂停 S-等待前置节点 T-等待消息触发")
    private String nodeState;

    @Column(name = "NODE_OPT_TAG")
    @Schema(title = "节点业务操作标签")
    private String nodeOptTag;

    @Column(name = "NODE_OPT_DESC")
    @Schema(title = "节点业务操作描述")
    private String nodeOptDesc;

    @Column(name = "SUB_FLOW_INST_ID")
    @Schema(title = "子流程实例ID")
    private String subFlowInstId;

    @Column(name = "UNIT_CODE")
    @Schema(title = "机构代码")
    private String unitCode;

    @Column(name = "STAGE_CODE")
    @Schema(title = "阶段代码")
    private String stageCode;

    /**
     * xz 行政角色  gw 岗位角色 bj 办件角色  en 工作流引擎
     */
    @Column(name = "ROLE_TYPE")
    @Schema(title = "角色类别", description = "XZ-行政角色 GW-岗位角色 BJ-项目/办件角色 EN-角色表达式 SF-预存表达式 RO-系统功能权限角色 OP-整模块委托")
    private String roleType;

    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    private String roleCode;

    @Column(name = "USER_CODE")
    @Schema(title = "用户代码-执行人")
    @DictionaryMap(value = "userCode", fieldName = "userName")
    private String userCode;

    @Column(name = "NODE_PARAM")
    @Schema(title = "节点参数")
    private String nodeParam;

    // D：通过 岗位角色 自动匹配 S：静态待办（usercode) 只有一人， 根据设定
    //静态分配可以根据 人员数量 不同自动转换为 P 抢先机制 T 多人操作 或者 流转到 人工分配节点 A artificial
    public static final String TASK_ASSIGN_TYPE_STATIC = "S";
    public static final String TASK_ASSIGN_TYPE_MULTI = "T";
    public static final String TASK_ASSIGN_TYPE_PRIOR = "P";
    public static final String TASK_ASSIGN_TYPE_ARTIFICIAL = "A";
    public static final String TASK_ASSIGN_TYPE_DYNAMIC = "D";

    @Column(name = "TASK_ASSIGNED")
    @Schema(title = "任务分配类别", description = "S-静态分配(指定单人) T-多人操作 P-抢先机制(先到先得) A-人工分配 D-动态分配(默认)")
    private String taskAssigned;

    public static final String RUN_TOKEN_GLOBAL = "T";
    public static final String RUN_TOKEN_ISOLATED = "R";
    public static final String RUN_TOKEN_INSERT = "L";
    //令牌： T * 表示正常运行的节点  R * 表示游离节点  L * 表示临时插入的节点
    @Column(name = "Run_Token")
    @Schema(title = "运行令牌")
    private String runToken;

    @Column(name = "GRANTOR")
    @Schema(title = "委托人")
    private String grantor;

    @Column(name = "last_updator")
    @Schema(title = "最后更新人")
    @DictionaryMap(value = "userCode", fieldName = "lastUpdateUserName")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    @Column(name = "TRANS_PATH")
    @Schema(title = "流转路径")
    private String transPath;

    @Column(name = "TIMER_STATUS")
    @Schema(title = "计时状态", description = "F-不计时(默认) T-计时中 P-计时暂停 W-已预警 E-已逾期处理 N-未开始 S-同步节点")
    private String timerStatus;

    @Column(name = "warning_time")
    @Schema(title = "预警时间")
    private Date warningTime;

    @Column(name = "deadline_time")
    @Schema(title = "最后期限")
    private Date deadlineTime;

    @Column(name = "pause_time")
    @Schema(title = "暂停时间")
    private Date pauseTime;

    @OneToOne(cascade = CascadeType.ALL, fetch = FetchType.LAZY, targetEntity = NodeInfo.class)
    @JoinColumn(name = "nodeId")
    @Schema(title = "节点定义", description = "该节点实例对应的节点定义")
    private NodeInfo node;

    //非持久化属性
    @Transient
    @Schema(title = "节点名称", description = "节点定义的名称")
    private String nodeName;

    @Transient
    @Schema(title = "流程业务名称", description = "流程关联的业务对象名称")
    private String flowOptName;

    @Transient
    @Schema(title = "流程业务主键", description = "流程关联的业务对象主键")
    private String flowOptId;

    @Transient
    @Schema(title = "是否可回收", description = "yes-可以回收 no-不可以回收")
    private String isRecycle;

    @Transient
    @Schema(title = "转移用户列表", description = "可以转移该任务的用户列表")
    private List<String> trainsUsers;

    @Transient
    @Schema(title = "业务参数JSON", description = "暂时用于返回数据，后面有好的解决方案再修改")
    private JSONObject optParamsJson;

    public NodeInstance() {
        this.timerStatus = "F";
        this.taskAssigned = "D";
        this.runToken = NodeInstance.RUN_TOKEN_GLOBAL;
        // this.node = new NodeInfo();
    }

    public String getNodeCode() {
        if (this.node == null) {
            return null;
        }
        return this.node.getNodeCode();
    }

    public boolean checkIsInRunning() {
        return Strings.CS.equalsAny(this.nodeState,
            "N", "W", "T");
    }

    public boolean checkIsNotCompleted() {
        return Strings.CS.equalsAny(this.nodeState,
            "N", "W", "T", "S", "P");
    }

    public boolean isTaskAssign() {
        return "T".equals(taskAssigned);
    }

    /**
     * 获得节点的运行令牌
     * 令牌： T* 表示正常运行的节点  R* 表示游离节点  L* 表示临时插入的节点
     * @return String
     */
    public String getRunToken() {
        if (runToken == null) {
            return "";
        }
        return runToken;
    }

    /**
     * 计算一个令牌token的上层token
     * @param token 当前令牌
     * @return 上层令牌
     */
    public static String calcSuperToken(String token) {
        if (token == null) {
            return "";
        }
        int nPos = token.lastIndexOf('.');
        if (nPos < 1) {
            return "";
        }
        return token.substring(0, nPos);
    }

    /**
     * 获取上层令牌
     * @return String
     */
    public String getParentToken() {
        return NodeInstance.calcSuperToken(runToken);
    }

    /**
     * 计算一个令牌token的主干token，临时插入节点去掉前面的L
     * 游离节点 在汇聚式暂不考虑 R 不用管 2018-8-13
     *
     * @param token 传入的参数
     * @return 主干token
     */
    private static String calcTrunkToken(String token) {
        if (token == null) {
            return "";
        }
        int nPos = 0;
        int nl = token.length();
        while (nPos < nl) {
            if (token.charAt(nPos) == 'L') {
                nPos++;
            } else {
                break;
            }
        }
        if (nPos >= nl) {
            return "";
        }
        return token.substring(nPos);
    }

    /**
     * 获取主干令牌
     * @return String
     */
    public String getTrunkToken() {
        return NodeInstance.calcTrunkToken(runToken);
    }

    /**
     * 计算一个令牌token的层次 （代）
     * @param token 令牌
     * @return  int
     */
    public static int calcTokenGeneration(String token) {
        if (token == null) {
            return 0;
        }
        int g = 1;
        int nl = token.length();
        for (int j = 0; j < nl; j++) {
            if (token.charAt(j) == '.') {
                g++;
            }
        }
        return g;
    }

    /**
     * 获取层次 （代)
     * @return int
     */
    public int getTokenGeneration() {
        return NodeInstance.calcTokenGeneration(runToken);
    }

    /**
     * 计算一个令牌token的的祖先
     * @param token 令牌
     * @param generation 代数
     * @return 祖先 String
     */
    public static String truncTokenGeneration(String token, int generation) {
        //修复数据错误的问题，一般是旧数据迁移引起的，正常运行是不会有这个错误的
        if (StringUtils.isBlank(token)) {
            return NodeInstance.RUN_TOKEN_GLOBAL;
        }
        int nPos = 0;
        int g = 0;
        int nl = token.length();
        while (nPos < nl) {
            if (token.charAt(nPos) == '.') {
                g++;
            }
            if (g >= generation) {
                break;
            }
            nPos++;
        }
        if (nPos >= nl) {
            return token;
        }
        //修复数据错误的问题，一般是旧数据迁移引起的，正常运行是不会有这个错误的
        if(nPos<1){
            return NodeInstance.RUN_TOKEN_GLOBAL;
        }
        return token.substring(0, nPos);
    }

    /**
     * 计算一个令牌token的的祖先
     * @param generation 代数
     * @return tring
     */
    public String getSuperGenerationToken(int generation) {
        return NodeInstance.truncTokenGeneration(this.getRunToken(), generation);
    }

    public void copy(NodeInstance other) {
        this.setNodeInstId(other.getNodeInstId());
        this.flowInstId = other.getFlowInstId();
        this.createTime = other.getCreateTime();
        this.lastUpdateTime = other.getLastUpdateTime();
        this.prevNodeInstId = other.getPrevNodeInstId();
        this.nodeState = other.getNodeState();
        this.subFlowInstId = other.getSubFlowInstId();
        this.unitCode = other.getUnitCode();
        this.transPath = other.getTransPath();
        this.taskAssigned = other.getTaskAssigned();
        this.runToken = other.getRunToken();
        this.lastUpdator = other.getLastUpdator();
        this.timerStatus = other.getTimerStatus();
        this.deadlineTime = other.getDeadlineTime();
        this.pauseTime = other.getPauseTime();
        this.stageCode = other.getStageCode();
        this.roleType = other.getRoleType();
        this.roleCode = other.getRoleCode();
        this.userCode = other.getUserCode();
        this.nodeId = other.getNodeId();
     }

    public void copyNotNullProperty(NodeInstance other) {
        if (other.getNodeInstId() != null) {
            this.setNodeInstId(other.getNodeInstId());
        }
        if (other.getFlowInstId() != null) {
            this.flowInstId = other.getFlowInstId();
        }
        if (other.getCreateTime() != null) {
            this.createTime = other.getCreateTime();
        }
        if (other.getLastUpdateTime() != null) {
            this.lastUpdateTime = other.getLastUpdateTime();
        }
        if (other.getPrevNodeInstId() != null) {
            this.prevNodeInstId = other.getPrevNodeInstId();
        }
        if (other.getNodeState() != null) {
            this.nodeState = other.getNodeState();
        }
        if (other.getSubFlowInstId() != null) {
            this.subFlowInstId = other.getSubFlowInstId();
        }
        if (other.getUnitCode() != null) {
            this.unitCode = other.getUnitCode();
        }
        if (other.getTransPath() != null) {
            this.transPath = other.getTransPath();
        }
        if (other.getTaskAssigned() != null) {
            this.taskAssigned = other.getTaskAssigned();
        }
        if (other.getRunToken() != null) {
            this.runToken = other.getRunToken();
        }
        if (other.getLastUpdator() != null) {
            this.lastUpdator = other.getLastUpdator();
        }
        if (other.getTimerStatus() != null)
            this.timerStatus = other.getTimerStatus();
        if (other.getDeadlineTime() != null)
            this.deadlineTime = other.getDeadlineTime();
        if (other.getPauseTime() != null)
            this.pauseTime = other.getPauseTime();
        if (other.getStageCode() != null) {
            this.stageCode = other.getStageCode();
        }
        if (other.getRoleType() != null) {
            this.roleType = other.getRoleType();
        }
        if (other.getRoleCode() != null) {
            this.roleCode = other.getRoleCode();
        }
        if (other.getUserCode() != null) {
            this.userCode = other.getUserCode();
        }
        if (other.getNodeId() != null) {
            this.nodeId = other.getNodeId();
        }
    }

    public void clearProperties() {
        this.createTime = null;
        this.lastUpdateTime = null;
        this.prevNodeInstId = null;
        this.nodeState = null;
        this.subFlowInstId = null;
        this.unitCode = null;
        this.transPath = null;
        this.taskAssigned = "D";
        this.timerStatus = null;
        this.deadlineTime = null;
        this.pauseTime = null;
        this.runToken = null;
        this.stageCode = null;
    }
}
