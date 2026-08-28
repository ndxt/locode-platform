package net.locode.platform.workflow.po;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.util.Date;

@Data
@Entity
@Table(name = "f_flow_event_info")
@Schema(title = "流程时间信息")
public class FlowEventInfo {

    @Id
    @Column(name = "FLOW_EVENT_ID")
    // 落库时为 null 自动生成 UUID22——与 FlowWarning 同款修复：此前缺失该注解，
    // FlowEventManagerImpl.saveNewEvent 不设主键，executeAutoNode 的 M 型节点与
    // flowScript 的 event 函数两条真实路径 insert 均因主键 NULL 报错
    @ValueGenerator(strategy = GeneratorType.UUID22)
    @Schema(title = "事件ID")
    private String flowEventId;

    @Column(name = "FLOW_INST_ID")
    @Schema(title = "流程ID")
    private String flowInstId;

    @Column(name = "SENDER_USER")
    @Schema(title = "发送人")
    private String senderUser;

    @Column(name = "EVENT_NAME")
    @Schema(title = "事件名称")
    private String eventName;

    @Column(name = "EVENT_PARAM")
    @Schema(title = "事件参数")
    private String eventParam;

    @Column(name = "RECEIVE_TIME")
    @Schema(title = "接收时间")
    private Date receiveTime;

    @Column(name = "OPT_TIME")
    @Schema(title = "操作时间")
    private Date optTime;

    public  static final String OPT_STATE_NORMAL = "N";
    /** 处理中：定时任务已认领（集群抢占标记），处理完成置 S/F/E；认领超时会被重新置回 N */
    public  static final String OPT_STATE_PROCESSING = "P";
    public  static final String OPT_STATE_SUCCESS = "S";
    public  static final String OPT_STATE_FAILED = "F";
    public  static final String OPT_STATE_EXPIRED = "E";
    /**
     * N:未处理 S：处理成功 F：处理失败 P：需要再次执行 E： 消息失效
     */
    @Column(name = "OPT_STATE")
    @Schema(title = "操作状态")
    private String optState;

    @Column(name = "OPT_RESULT")
    @Schema(title = "操作结果")
    private String optResult;

    public FlowEventInfo(){
        this.optState = OPT_STATE_NORMAL;
        this.receiveTime = DatetimeOpt.currentUtilDate();
        this.optTime = this.receiveTime;
    }
}
