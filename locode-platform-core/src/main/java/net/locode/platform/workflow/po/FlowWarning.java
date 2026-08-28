package net.locode.platform.workflow.po;

import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;

import java.util.Date;

@Data
@Entity
@Table(name = "f_flow_runtime_warning")
@Schema(title = "流程运行时预警信息", description="流程运行时预警信息")
public class FlowWarning {

    /**
     * 落表记录工厂（L4 收敛：催办/审批结果通知/定时任务预警三处共用的字段组装，
     * warningTime 取当前时刻，主键由 @ValueGenerator 生成，moduleId/stageCode
     * 由个别调用方自行补设）。
     *
     * @param warningType 预警类型（W 预警/催办、E 超时动作、A 审批结果、R 重试、D 死信）
     * @param objType     对象类别（N 节点 / F 流程 / S 阶段）
     * @param flowInstId  流程实例 ID
     * @param nodeInstId  节点实例 ID
     * @param sendUsers   接收人（催办单人 / 通知多人列表字符串）
     * @param warningMsg  消息文案
     * @return 已就绪待落表的预警记录
     */
    public static FlowWarning of(String warningType, String objType, String flowInstId,
            String nodeInstId, String sendUsers, String warningMsg) {
        FlowWarning warning = new FlowWarning();
        warning.setWarningType(warningType);
        warning.setObjType(objType);
        warning.setFlowInstId(flowInstId);
        warning.setNodeInstId(nodeInstId);
        warning.setSendUsers(sendUsers);
        warning.setWarningMsg(warningMsg);
        warning.setWarningTime(new Date());
        return warning;
    }

    /**
     * 计时状态 N 为未开始（只用于阶段） F 不计是 、T 计时 、P 暂停 、 W 已预警 、 E 已逾期处理、 S 同步节点
     */
    //不计时 F、 计时 T(有期限)、暂停P 忽略(无期限)
    public static final String TIMER_STATUS_NOT_BEGIN = "N";
    public static final String TIMER_STATUS_NO_LIMIT = "F";
    public static final String TIMER_STATUS_RUN = "T";
    public static final String TIMER_STATUS_SUSPEND = "P";
    public static final String TIMER_STATUS_WARN = "W";
    public static final String TIMER_STATUS_EXCEED = "E";
    public static final String TIMER_STATUS_SYNC = "S";
    /** 超时动作重试中（R-C）：非 TIMER_STATUS 值，是 f_flow_runtime_warning.warningType 的取值 */
    public static final String WARNING_TYPE_RETRY = "R";
    /** 超时动作死信（R-C）：重试超限的终态记录，同上 */
    public static final String WARNING_TYPE_DEAD_LETTER = "D";
    /** 审批结果通知（A5-1）：审批环节通过/否决收敛时的结果告知记录 */
    public static final String WARNING_TYPE_APPROVE_RESULT = "A";
    // 人工催办（A5-2）与超时预警是同一概念（提醒办理人尽快处理），复用 warningType="W"，
    // 仅由 warningMsg 中的"催办人：xxx"区分触发来源；approve.urge.dailyLimit 限次
    // 对两者合计计数（该待办每日最多提醒 N 次）

    @Id
    @Column(name = "WARNING_ID")
    // 落库时为 null 自动生成 UUID22——此前缺失该注解，f_flow_runtime_warning 的
    // 所有真实 insert（超时预警/重试/死信，FlowTimedTaskImpl.saveFlowWarning）
    // 都会因主键 NULL 报错，仅有 Mockito 单测 mock dao 未暴露
    @ValueGenerator(strategy = GeneratorType.UUID22)
    @Schema(title = "预警ID")
    private String warningId;

    @Column(name = "FLOW_INST_ID")
    @Schema(title = "流程实例ID")
    private String flowInstId;

    @Column(name = "NODE_INST_ID")
    @Schema(title = "节点实例ID")
    private String nodeInstId;

    @Column(name = "MODULE_ID")
    @Schema(title = "模块ID")
    private String moduleId;

    @Column(name = "STAGE_CODE")
    @Schema(title = "流程阶段")
    private String stageCode;

    @Column(name = "OBJ_TYPE")
    @Schema(title = "预警对象类型")
    private String objType;

    @Column(name = "WARNING_TYPE")
    @Schema(title = "预警类型")
    private String warningType;

    @Column(name = "WARNING_TIME")
    @Schema(title = "预警时间")
    @OrderBy("DESC")
    private Date warningTime;

    @Column(name = "SEND_USERS")
    @Schema(title = "发送用户")
    private String sendUsers;

    @Column(name = "WARNING_MSG")
    @Schema(title = "预警消息")
    private String warningMsg;
}
