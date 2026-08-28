package net.locode.platform.workflow.dto;

import com.centit.support.algorithm.StringBaseOpt;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.Map;

/**
 * Created by codefan on 17-9-11.
 * @author codefan
 *
 * String nodeInstId, String userCode, String grantorCode,
 *                                       String unitCode,
 *                                       Map<Long, Set<String>> nodeUnits, Map<Long, Set<String>> nodeOptUsers
 */
@Data
@EqualsAndHashCode(callSuper = true)
public class SubmitOptOptions extends FlowOptParamOptions {

    /** 审批结果枚举：同意 */
    public static final String APPROVAL_RESULT_AGREE = "agree";
    /** 审批结果枚举：有条件同意（二次同意） */
    public static final String APPROVAL_RESULT_AGREE2 = "agree2";
    /** 审批结果枚举：拒绝 */
    public static final String APPROVAL_RESULT_REJECT = "reject";

    /**
     * 流程代码
     */
    @Schema(title = "流程节点实例ID，这个变量是必须的", requiredMode = Schema.RequiredMode.REQUIRED)
    private String nodeInstId;

    /**
     * 授权用户，在作为被授权人时需要
     */
    @Schema(title ="授权用户，在作为被授权人时需要")
    private String grantorCode;

    @Schema(title = "节点业务标签")
    private String nodeOptTag;

    @Schema(title = "节点业务数据")
    private String nodeOptDesc;

    /**
     * 审批结果（语义便捷参数）：agree 同意 / agree2 有条件同意（二次同意）/ reject 拒绝。
     * 非空时提交入口校验枚举并映射到 nodeOptTag/nodeOptDesc（与直接写 tag 等价，语义收口）。
     */
    @Schema(title = "审批结果：agree 同意 / agree2 有条件同意 / reject 拒绝；非空时映射到节点业务标签")
    private String approvalResult;

    /**
     * 审批意见（语义便捷参数）：映射到 nodeOptDesc（若同时显式传了 nodeOptDesc，以 approvalOpinion 优先拼接）。
     */
    @Schema(title = "审批意见，非空时映射到节点业务数据")
    private String approvalOpinion;

    /**
     * 自由链（approve.mode=F）后加签的下一审批人：与 approvalResult=agree 同提交流流语义为
     * "同意并转审"（节点重开给该人）；不带则链终止收敛通过；reject 时忽略。
     * 仅审批节点（带 approve 规则）的 F 模式生效，其他节点忽略。
     */
    /**
     * 自由链加签的下一审批人（approve.mode=F 节点生效）。
     * 宽松语义：提交不必携带 approvalResult——reject 时本字段被忽略（§4.4a 拒绝即
     * 整链否决，无处加签），agree 或普通提交（不带审批结论）时指定了本字段即推进
     * 加签链，不指定则链终止收敛。L 逐层模式忽略本字段（按 param 列表轮次推进）。
     */
    @Schema(title = "自由链加签的下一审批人（approve.mode=F 节点生效；reject 时忽略）")
    private String nextApprover;

    /**
     * 驳回动作（A4-1，办理人显式动作）：approvalResult=reject 时可传 toStart
     * 覆盖节点配置的拒绝策略，直接"驳回到发起人"重置回首节点——驳回从管理员调度
     * 语义（resetFlowToThisNode）变为办理语义；仅 toStart 一个合法值，其他值忽略。
     * 提交链路办理人校验（checkTaskGrantor）天然覆盖权限：非办理人不可调用。
     */
    @Schema(title = "驳回动作：toStart 驳回到发起人（reject 时覆盖节点拒绝策略）")
    private String rejectAction;

    public static SubmitOptOptions create(){
        return new SubmitOptOptions();
    }

    public SubmitOptOptions nodeInst(String nodeInstId){
        this.nodeInstId = nodeInstId;
        return this;
    }

    public SubmitOptOptions grantor(String grantorCode){
        this.grantorCode = grantorCode;
        return this;
    }

    public SubmitOptOptions nodeDesc(String optDesc){
        this.nodeOptDesc = optDesc;
        return this;
    }

    public SubmitOptOptions nodeTag(String optTag){
        this.nodeOptTag = optTag;
        return this;
    }

    public SubmitOptOptions approvalResult(String approvalResult){
        this.approvalResult = approvalResult;
        return this;
    }

    public SubmitOptOptions approvalOpinion(String approvalOpinion){
        this.approvalOpinion = approvalOpinion;
        return this;
    }

    public SubmitOptOptions nextApprover(String nextApprover){
        this.nextApprover = nextApprover;
        return this;
    }

    public SubmitOptOptions rejectAction(String rejectAction){
        this.rejectAction = rejectAction;
        return this;
    }

    public void loadFromMap(Map<String, Object> optParams){
        if(optParams == null || optParams.isEmpty()) return;
        if(optParams.containsKey("grantorCode")){
            this.grantorCode = StringBaseOpt.castObjectToString(optParams.get("grantorCode"));
        }
        if(optParams.containsKey("nodeOptTag")){
            this.nodeOptTag = StringBaseOpt.castObjectToString(optParams.get("nodeOptTag"));
        }
        if(optParams.containsKey("nodeOptDesc")){
            this.nodeOptDesc = StringBaseOpt.castObjectToString(optParams.get("nodeOptDesc"));
        }
        if(optParams.containsKey("approvalResult")){
            this.approvalResult = StringBaseOpt.castObjectToString(optParams.get("approvalResult"));
        }
        if(optParams.containsKey("approvalOpinion")){
            this.approvalOpinion = StringBaseOpt.castObjectToString(optParams.get("approvalOpinion"));
        }
        if(optParams.containsKey("nextApprover")){
            this.nextApprover = StringBaseOpt.castObjectToString(optParams.get("nextApprover"));
        }
        if(optParams.containsKey("rejectAction")){
            this.rejectAction = StringBaseOpt.castObjectToString(optParams.get("rejectAction"));
        }
        super.loadFromMap(optParams);
    }

}
