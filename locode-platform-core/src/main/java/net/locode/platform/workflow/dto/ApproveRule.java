package net.locode.platform.workflow.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

/**
 * 审批节点声明式收敛规则（workflow-approve-mode-plan §4.3）。
 *
 * <p>承载于 C 节点 {@code optParam}（PageBinding JSON）的 {@code approve} 键，
 * 由 {@code PageBindingSupport.parseApproveRule} 解析；无该键 = 非审批节点，
 * 引擎行为完全不变。</p>
 *
 * <pre>{@code
 * "approve": {
 *   "mode": "S",            // S 会签 / O 或签 / W 票决 / L 逐层 / F 自由链（加签）
 *   "param": "2",           // W 票决参数（整数票数或 0-1 比率）；L 逐层人员列表变量名；F 首审人
 *   "reject": "end",        // 拒绝策略 end/toStart/toPrev/route，缺省 end
 *   "maxChainLength": 10,   // F 自由链链长上限（可选，缺省不限）
 *   "urge": {"dailyLimit": 2}  // 催办按日限次（可选，缺省不限次，§5.7-3）
 * }
 * }</pre>
 */
@Data
@Schema(description = "审批节点声明式收敛规则（C 节点 optParam.approve 键）")
public class ApproveRule {

    /** 会签：全部同意才过，任一拒绝立即否决 */
    public static final String MODE_COUNTERSIGN = "S";
    /** 或签：任一同意即过，全部提交且无同意则否决 */
    public static final String MODE_OR_SIGN = "O";
    /** 票决：同意数达标即过（param 整数票数或 0-1 比率），不可能达标则否决 */
    public static final String MODE_VOTE = "W";
    /** 逐层：有序逐人审批（A3 实现，A2 预留枚举） */
    public static final String MODE_LAYER = "L";
    /** 自由链后加签（A3 实现，A2 预留枚举） */
    public static final String MODE_FREE_CHAIN = "F";

    /** 拒绝策略：终止流程（置 F） */
    public static final String REJECT_END = "end";
    /** 拒绝策略：回上一环节（A3 补 toStart/route，A2 先行 end/toPrev） */
    public static final String REJECT_TO_PREV = "toPrev";
    /** 拒绝策略：回发起人（A4 实现） */
    public static final String REJECT_TO_START = "toStart";
    /** 拒绝策略：走否决出口线（A3 实现） */
    public static final String REJECT_ROUTE = "route";

    /** 审批模式 S/O/W/L/F */
    @Schema(description = "审批模式：S 会签 / O 或签 / W 票决 / L 逐层 / F 自由链")
    private String mode;

    /** W 票决参数（整数或 0-1 比率）；L 逐层人员列表变量名；F 首审人 */
    @Schema(description = "模式参数：W 票决阈值（整数或 0-1 比率）/ L 人员列表变量名 / F 首审人")
    private String param;

    /** 拒绝策略 end/toStart/toPrev/route，缺省 end */
    @Schema(description = "拒绝策略：end 终止 / toPrev 回上一环节 / toStart 回发起人 / route 走否决线")
    private String reject;

    /** F 自由链链长上限（可选，缺省不限） */
    @Schema(description = "F 自由链链长上限，缺省不限")
    private Integer maxChainLength;

    /**
     * S/O/W/F 到达时自动沿用同意结果（去重），缺省 true；办理人已在本流程
     * 审批节点同意过、或为流程发起人时自动完成。false 要求实际办理。
     * L 严格按有序名单逐轮办理，不使用此开关。
     */
    @Schema(description = "S/O/W/F 到达时自动同意，缺省 true；L 始终逐轮实际办理")
    private Boolean dedup;

    /**
     * 允许无结论提交（R5，交叉检查 B5）：缺省 false——审批节点提交必须携带
     * 审批结果枚举（agree/agree2/reject），防"空白票"语义分叉（S 模式空白票
     * 等效同意、W 模式等效弃权）。显式 true 放行（兼容自定义页面直调）。
     */
    @Schema(description = "允许无审批结论提交，缺省 false（必须给结论）")
    private Boolean allowBlankSubmit;

    /**
     * 拒绝必填意见（E2）：缺省 false；true 时 reject 提交必须携带审批意见
     * （approvalOpinion/nodeOptDesc 非空），政企"驳回须写明理由"合规要求。
     */
    @Schema(description = "拒绝时必须填写审批意见，缺省 false")
    private Boolean opinionRequired;

    /**
     * 催办按日限次（A5-2，approve.urge.dailyLimit，可选）：配了后端按日限次
     * 拒绝超限催办，未配不限次（前端冷却控制，§5.7-3）。
     */
    @Schema(description = "催办按日限次（approve.urge.dailyLimit），缺省不限次")
    private Integer urgeDailyLimit;

    /**
     * 归一化后的拒绝策略（reject 为空时按 end 处理）
     */
    public String rejectStrategy() {
        return StringUtils.defaultIfBlank(reject, REJECT_END);
    }

    /**
     * 同人自动沿用是否生效（缺省 true）
     */
    public boolean isDedup() {
        return dedup == null || dedup;
    }

    /**
     * 是否允许无审批结论提交（缺省 false）
     */
    public boolean isAllowBlankSubmit() {
        return allowBlankSubmit != null && allowBlankSubmit;
    }

    /**
     * 拒绝时是否必须填写审批意见（缺省 false）
     */
    public boolean isOpinionRequired() {
        return opinionRequired != null && opinionRequired;
    }
}
