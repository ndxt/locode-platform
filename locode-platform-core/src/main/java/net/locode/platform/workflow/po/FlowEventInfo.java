package net.locode.platform.workflow.po;

import com.centit.support.algorithm.DatetimeOpt;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_flow_event_info")
@Schema(title = "流程时间信息")
public class FlowEventInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_EVENT_ID")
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
