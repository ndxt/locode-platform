package net.locode.platform.foundation.po;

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
@Table(name = "f_system_notify")
@Schema(title = "系统通知信息")
public class SystemNotify implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "NOTIFY_ID")
    @Schema(title = "通知ID", description = "通知ID")
    private String notifyId;

    @Id
    @Column(name = "USER_CODE")
    @Schema(title = "接收用户代码", description = "用户代码")
    private String userCode;

    @Column(name = "SEND_TYPE")
    @Schema(title = "发送类别", description = "WEB、APP_PUSH、IM、")
    private String sendType;

    @Column(name = "SEND_STATUS")
    @Schema(title = "发送状态")
    private String sendStatus;

    @Column(name = "NOTICE_TIME")
    @Schema(title = "发送时间", description = "发送时间")
    private Date noticeTime;

    @Column(name = "NOTIFY_SUBJECT")
    @Schema(title = "主题", description = "主题")
    private String notifySubject;

    @Column(name = "NOTIFY_CONTENT")
    @Schema(title = "正文", description = "正文")
    private String notifyContent;

    @Column(name = "top_unit")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "application_id")
    @Schema(title = "所属应用")
    private String applicationId;

    @Column(name = "module_id")
    @Schema(title = "关联业务类别", description = "关联业务类别")
    private String moduleId;

    @Column(name = "rel_opt_tag")
    @Schema(title = "关联业务主键", description = "复合主键用json")
    private String relOptTag;

    @Column(name = "NOTIFY_TYPE")
    @Schema(title = "通知类别", description = "通知类别")
    private String notifyType;

    @Column(name = "READ_STATUS")
    @Schema(title = "阅读状态", description = "阅读状态")
    private String readStatus;

    @Column(name = "READING_TIME")
    @Schema(title = "阅读时间", description = "阅读时间")
    private Date readingTime;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;
}
