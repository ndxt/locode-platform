package net.locode.platform.workflow.po;

import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Entity
@Table(name = "F_FLOW_NODE_INFO")
@Schema(title = "流程节点信息")
public class NodeInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "NODE_ID")
    @Schema(title = "节点ID")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String nodeId;

    @Column(name = "FLOW_CODE")
    @Schema(title = "流程代码")
    private String flowCode;

    @Column(name = "flow_version")
    @Schema(title = "版本")
    private Long flowVersion;

    @Column(name = "NODE_CODE")
    @Schema(title = "节点代码")
    private String nodeCode;

    @Column(name = "STAGE_CODE")
    @Schema(title = "阶段代码")
    private String stageCode;

    public static final String NODE_TYPE_START    = "A";
    @Deprecated
    public static final String NODE_TYPE_FIRST    = "B";
    public static final String NODE_TYPE_OPT      = "C";
    public static final String NODE_TYPE_AUTO     = "D";
    public static final String NODE_TYPE_SYNC     = "E";
    public static final String NODE_TYPE_END      = "F";
    public static final String NODE_TYPE_ROUTE    = "R";
    public static final String NODE_TYPE_SUBFLOW    = "S";
    /**
     * A:开始（这个在数据库中其实不存在）
     * --B:首节点(首节点不能是路由节点，如果是路由节点请设置为 哑元，跳转到后一个节点； B 的处理换个C一样)
     * C:业务节点
     * D:自动运行节点
     * R:路由节点
     * E:同步节点（消息响应节点，或等待时间）
     * F:结束
     * S:子流程
     */
    @Column(name = "NODE_TYPE")
    @Schema(title = "节点类型")
    private String nodeType;

    @Column(name = "NODE_NAME")
    @Schema(title = "节点名")
    private String nodeName;

    /**NODE_TYPE == NODE_TYPE_OPT
     * optRuntType A: 指定到人 唯一执行人 B: 动态分配 C: 多人操作（已废弃）
     * */
    public static final String OPT_RUN_TYPE_NORMAL   = "A";
    public static final String OPT_RUN_TYPE_DYNAMIC  = "B";
    public static final String OPT_RUN_TYPE_TEAMWORK = "C";

    /**
     * NODE_TYPE == NODE_TYPE_AUTO
     * autoRunType ：
     * N：无操作、哑元
     * B：调用Bean包括远程Bean 废弃
     * S：脚本
     * M：发送消息
     * C：接口调用
     * */
    public static final String AUTO_NODE_OPT_CODE_NONE    = "N"; // N：无操作、哑元
    public static final String AUTO_NODE_OPT_CODE_SCRIPT  = "S"; // S：执行脚本
    public static final String AUTO_NODE_OPT_CODE_MESSAGE = "M"; // M：发送消息
    public static final String AUTO_NODE_OPT_CODE_CALL    = "C"; // C：接口调用
    /**
     * NODE_TYPE == NODE_TYPE_ROUTE
     * routerType
     * D:分支 E:汇聚  G：多实例节点  H：并行  R：游离
     */
    public static final String ROUTER_TYPE_BRANCH    = "D";
    public static final String ROUTER_TYPE_COLLECT   = "E";
    public static final String ROUTER_TYPE_PARALLEL  = "H";
    public static final String ROUTER_TYPE_MULTI_INST= "G";
    public static final String ROUTER_TYPE_ISOLATED  = "R";
    //public static final String ROUTER_TYPE_SYNC      = "S";

    /**
     * NODE_TYPE == NODE_TYPE_SYNC
     * nodeSyncType
     * T：时间触发
     * M：消息触发
     * */
    public static final String SYNC_NODE_TYPE_TIME    = "T";
    public static final String SYNC_NODE_TYPE_MESSAGE = "M";

    /**
     * optType 为一个多种意义的字段
     */
    @JSONField(serialize = false, deserialize = false)
    @Column(name = "OPT_TYPE")
    @Schema(title = "操作类型")
    private String optType;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "所属业务系统")
    private String applicationId;

    @Column(name = "MODULE_ID")
    @Schema(title = "所属业务模块")
    private String moduleId;

    /**
     * 业务页面代码 关联到 API接口ID
     **/
    @Schema(title = "业务页面代码 API接口ID")
    @Column(name = "OPT_API_ID")
    private String optApiId;

    @Column(name = "OPT_PARAM")
    @Schema(title = "操作参数")
    private String optParam;

    @Column(name = "SUB_FLOW_CODE")
    @Schema(title = "子流程代码")
    private String subFlowCode;

    public static final String NODE_NOTICE_TYPE_NONE  = "N";
    public static final String NODE_NOTICE_TYPE_DEFAULT  = "D";
    /**
     * 通知类别
     */
    @Column(name = "NOTICE_TYPE")
    @Schema(title = "通知了行")
    private String noticeType;

    @Column(name = "NOTICE_MESSAGE")
    @Schema(title = "通知消息")
    private String noticeMessage;

    @Column(name = "ROLE_TYPE")
    @Schema(title = "角色类别")
    private String roleType;

    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    private String roleCode;

    @Column(name = "UNIT_EXP")
    @Schema(title = "结构表达式")
    private String unitExp;

    @Column(name = "POWER_EXP")
    @Schema(title = "权限表达式")
    private String powerExp;

    public static final String ROUTER_MULTI_TYPE_UNIT  = "D";
    public static final String ROUTER_MULTI_TYPE_USER  = "U";
    public static final String ROUTER_MULTI_TYPE_VALUE = "V";

    @Column(name = "multi_Inst_Type")
    @Schema(title = "多实例类型")
    private String multiInstType;

    @Column(name = "multi_Inst_Param")
    @Schema(title = "多实例参数")
    private String multiInstParam;

    public static final String ROUTER_COLLECT_TYPE_ALL_COMPLETED  = "A";
    public static final String ROUTER_COLLECT_TYPE_LEAST_COMPLETED  = "R";
    public static final String ROUTER_COLLECT_TYPE_MOST_UNCOMPLETED = "L";
    public static final String ROUTER_COLLECT_TYPE_RATE  = "V";
    public static final String ROUTER_COLLECT_TYPE_EXTRA = "E";

    /**
     * A 所有都完成，R 至少有X完成，L 至多有X未完成， V 完成比率达到X ，E  外埠判断
     */
    @Column(name = "converge_Type")
    @Schema(title = "汇聚类型")
    private String convergeType;

    @Column(name = "converge_Param")
    @Schema(title = "汇聚参数")
    private String convergeParam;

    @Column(name = "NODE_DESC")
    @Schema(title = "节点描述")
    private String nodeDesc;

    public static final String TIME_LIMIT_TYPE_IGNORE    = "I";
    public static final String TIME_LIMIT_TYPE_NONE      = "N";
    public static final String TIME_LIMIT_TYPE_FIX       = "F";
    public static final String TIME_LIMIT_TYPE_CYCLE     = "C";
    /**
     * 期限类别 I ： 未设置（ignore 在流转线上默认 ）、
     * N 无 (无期限 none 默认) 、
     * F 每实例固定期限 fix 、
     * C 节点固定期限  cycle、
     * H 继承其他节点期限 hierarchical。
     */
    @Column(name = "Limit_Type")
    @Schema(title = "时间约束类型")
    private String limitType;

    @Column(name = "Time_Limit")
    @Schema(title = "时间约束参数")
    private String timeLimit;

    public static final String TIME_LIMIT_INHERIT_NONE    = "0";
    public static final String TIME_LIMIT_INHERIT_LEAD    = "1";
    public static final String TIME_LIMIT_INHERIT_ASSIGNED = "2";
    /**
     *  0：不继承， 1 ：继承前节点 2 ：继承指定节点；
     */
    @Column(name = "inherit_Type")
    @Schema(title = "继承类别")
    private String inheritType;

    @Column(name = "inherit_Node_Code")
    @Schema(title = "继承节点代码")
    private String inheritNodeCode;

    public static final String TIME_EXPIRE_OPT_NONE    = "O";
    public static final String TIME_EXPIRE_OPT_NOTIFY  = "N";
    public static final String TIME_EXPIRE_OPT_SUSPEND = "X";
    public static final String TIME_EXPIRE_OPT_END_FLOW= "E";
    public static final String TIME_EXPIRE_OPT_SUBMIT  = "C";
    public static final String TIME_EXPIRE_OPT_CALL_API= "A";
    /**
     * N：仅通知， O:不处理 ，X：挂起，E：终止（流程）， C：完成（强制提交,提交失败就挂起）
     * A ：调用api
     */
    @Column(name = "Expire_Opt")
    @Schema(title = "超时操作")
    private String expireOpt;

    @Column(name = "Warning_Rule")
    @Schema(title = "预警规则")
    private String warningRule;

    @Column(name = "Warning_Param")
    @Schema(title = "预警参数")
    private String warningParam;

    @Column(name = "RISK_INFO")
    @Schema(title = "风险信息")
    private String riskInfo;

    @Column(name = "NOTICE_USER_EXP")
    @Schema(title = "通知用户表达式")
    private String noticeUserExp;

    @Column(name = "EXPIRE_CALL_API")
    @Schema(title = "操作操作API")
    private String expireCallApi;

    @Column(name = "SOURCE_ID")
    @Schema(title = "模板来源")
    @JSONField(serialize = false)
    private String sourceId;

    @JSONField(serialize=false)
    @Transient
    private FlowInfo flowDefine;
    // Constructors
    /** default constructor */
    public NodeInfo() {
        this.inheritType = "0";
    }

    /** minimal constructor */
    public NodeInfo(String nodeid, String nodetype) {
        this.nodeId = nodeid;
        this.nodeType = nodetype;
        this.inheritType = "0";
    }

    public String getOptRunType(){
        return NODE_TYPE_OPT.equals(this.nodeType)?this.optType: null;
    }

    public void setOptRunType(String optRunType){
        // 自动执行节点的流程图json中optRunType为D, 子流程节点的流程图json中optRunType为S
        if (!NODE_TYPE_AUTO.equals(optRunType) && !NODE_TYPE_SUBFLOW.equals(optRunType)) {
            this.nodeType = NODE_TYPE_OPT;
            this.optType = optRunType;
        }
    }

    public String getAutoRunType(){
        return NODE_TYPE_AUTO.equals(this.nodeType)?this.optType: null;
    }

    public void setAutoRunType(String autoRunType){
        this.nodeType = NODE_TYPE_AUTO;
        this.optType = autoRunType;
    }

    public String getRouterType(){
        return NODE_TYPE_ROUTE.equals(this.nodeType)?this.optType: null;
    }

    public void setRouterType(String routerType){
        this.nodeType = NODE_TYPE_ROUTE;
        this.optType = routerType;
    }

    public String getNodeSyncType(){
        return NODE_TYPE_SYNC.equals(this.nodeType)?this.optType: null;
    }

    public String getMessageCode(){
        return this.optApiId;
    }

    public void setMessageCode(String messageCode){
        this.optApiId = messageCode;
    }

    public void setNodeSyncType(String nodeSyncType){
        this.nodeType = NODE_TYPE_SYNC;
        this.optType = nodeSyncType;
    }

    public void copy(NodeInfo other) {
        //this.setNodeId(other.getNodeId());
        this.setFlowDefine(other.getFlowDefine());
        //this.getFlowDefine().setFlowCode(other.getFlowCode());
        this.nodeType = other.getNodeType();
        this.nodeName = other.getNodeName();
        this.optType = other.getOptType();

        this.applicationId = other.getApplicationId();
        this.moduleId = other.getModuleId();
        this.optApiId = other.getOptApiId();
        this.optParam = other.getOptParam();
        this.subFlowCode = other.getSubFlowCode();
        this.roleType = other.getRoleType();
        this.roleCode = other.getRoleCode();
        this.unitExp = other.getUnitExp();
        this.powerExp = other.getPowerExp();
        this.nodeDesc = other.getNodeDesc();
        this.timeLimit = other.getTimeLimit();
        this.expireOpt = other.getExpireOpt();
        this.stageCode =other.getStageCode();
        //this.routerType=other.getRouterType();
        this.multiInstType=other.getMultiInstType();
        this.multiInstParam=other.getMultiInstParam();
        this.convergeParam=other.getConvergeParam();
        this.convergeType=other.getConvergeType();
        this.warningParam=other.getWarningParam();
    }

    public void copyNotNullProperty(NodeInfo other) {

        /*if (other.getNodeId() != null)
            this.setNodeId(other.getNodeId());*/

        if( other.getFlowDefine() != null)
            this.setFlowDefine(other.getFlowDefine());

        if (other.getNodeType() != null)
            this.nodeType = other.getNodeType();
        if (other.getNodeName() != null)
            this.nodeName = other.getNodeName();
        if (other.getOptType() != null)
            this.optType = other.getOptType();
        if (other.getApplicationId() != null)
            this.applicationId = other.getApplicationId();
        if (other.getModuleId()!=null)
            this.moduleId = other.getModuleId();
        if (other.getOptParam() != null)
            this.optParam = other.getOptParam();
        if (other.getOptApiId() != null)
            this.optApiId = other.getOptApiId();
        if (other.getSubFlowCode() != null)
            this.subFlowCode = other.getSubFlowCode();
        if (other.getRoleType() != null)
            this.roleType = other.getRoleType();
        if (other.getRoleCode() != null)
            this.roleCode = other.getRoleCode();
        if (other.getUnitExp() != null)
            this.unitExp = other.getUnitExp();
        if (other.getPowerExp() != null)
            this.powerExp = other.getPowerExp();
        if (other.getNodeDesc() != null)
            this.nodeDesc = other.getNodeDesc();
        if (other.getTimeLimit() != null)
            this.timeLimit = other.getTimeLimit();
        if (other.getExpireOpt() != null)
            this.expireOpt = other.getExpireOpt();
        if (other.getStageCode()!=null)
            this.stageCode =other.getStageCode();
        if (other.getNoticeMessage()!=null)
            this.noticeMessage=other.getNoticeMessage();
        if (other.getNoticeType()!=null)
            this.noticeType=other.getNoticeType();

        //if (other.getRouterType()!=null)
        //    this.routerType=other.getRouterType();
        if (other.getMultiInstType()!=null)
            this.multiInstType=other.getMultiInstType();
        if (other.getMultiInstParam()!=null)
            this.multiInstParam=other.getMultiInstParam();
        if (other.getConvergeParam()!=null)
            this.convergeParam=other.getConvergeParam();
        if (other.getConvergeType()!=null)
            this.convergeType=other.getConvergeType();
        if (other.getWarningParam()!=null)
            this.warningParam=other.getWarningParam();
    }

    public void clearProperties(){
        this.nodeId = null;
        this.getFlowDefine().setFlowVersion(null);
        this.getFlowDefine().setFlowCode(null);
        this.nodeType =  null;
        this.nodeName =  null;
        this.optType =  null;
        this.applicationId =  null;
        this.moduleId =  null;
        this.optApiId = null;
        this.optParam =  null;
        this.subFlowCode = null;
        this.roleType = null;
        this.roleCode =  null;
        this.unitExp =  null;
        this.powerExp = null;
        this.nodeDesc = null;
        this.timeLimit = null;
        this.stageCode =null;
        this.expireOpt =  null;
        this.noticeType = null;
        this.noticeMessage = null;
        //this.routerType=null;
        this.multiInstType=null;
        this.multiInstParam=null;
        this.convergeParam=null;
        this.convergeType=null;
        this.warningParam=null;
    }

}
