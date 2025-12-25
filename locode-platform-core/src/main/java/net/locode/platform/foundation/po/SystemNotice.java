package net.locode.platform.foundation.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.notification.NoticeMessage;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_system_notice")
@Schema(title = "系统通知信息")
public class SystemNotice implements Serializable {

    public static final String NOTICE_STATUS_UNSENT = "U";
    public static final String NOTICE_STATUS_UNREAD = NOTICE_STATUS_UNSENT;
    public static final String NOTICE_STATUS_SEND_FAIL = "F";
    public static final String NOTICE_STATUS_SEND_SUCCEED = "S";
    public static final String NOTICE_STATUS_READ = NOTICE_STATUS_SEND_SUCCEED;

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "NOTICE_ID")
    @Schema(title = "通知ID", description = "通知ID")
    private String noticeId;

    @Id
    @Column(name = "USER_CODE")
    @Schema(title = "接收用户代码", description = "用户代码")
    private String userCode;

    @Column(name = "SEND_TYPE")
    @Schema(title = "发送类别", description = "WEB、APP_PUSH、IM、inner")
    private String sendType;

    @Column(name = "NOTICE_STATUS")
    @Schema(title = "通知状态 U 未发送（未读） F 发送失败  S 发送成功（已读）")
    private String noticeStatus;

    @Column(name = "EXTRA_PARAMS")
    @Schema(title = "扩展参数，发送外部用户时使用，这个可以用于对接短信或者第三方服务")
    private String extraParams;

    @Column(name = "NOTICE_TIME")
    @Schema(title = "发送时间， 内部消息的阅读时间", description = "发送时间")
    private Date noticeTime;

    @Column(name = "CONTENT_TYPE")
    @Schema(title = "通知内容类别", description = "通知内容类别")
    private String contentType;

    @Column(name = "MSG_SUBJECT")
    @Schema(title = "主题", description = "主题")
    private String msgSubject;

    @Column(name = "MSG_CONTENT")
    @Schema(title = "正文", description = "正文")
    private String msgContent;

    @Column(name = "top_unit")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "application_id")
    @Schema(title = "所属应用")
    private String applicationId;

    @Column(name = "module_id")
    @Schema(title = "关联业务类别", description = "关联业务类别")
    private String moduleId;

    @Column(name = "opt_method")
    @Schema(title = "接口方法", description = "接口方法")
    private String optMethod;

    @Column(name = "rel_opt_tag")
    @Schema(title = "关联业务主键", description = "复合主键用json")
    private String relOptTag;

    @Column(name = "CREATOR")
    @Schema(title = "发送人, 创建人")
    private String creator;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    /**
     * 从NoticeMessage复制相同的属性到this对象中
     * @param noticeMessage 消息对象
     */
    public void copyFromMsg(NoticeMessage noticeMessage) {
        if(noticeMessage == null) {
            return;
        }
        this.contentType = noticeMessage.getContentType();
        this.msgSubject = noticeMessage.getMsgSubject();
        this.msgContent = noticeMessage.getMsgContent();
        this.topUnit = noticeMessage.getTopUnit();
        this.applicationId = noticeMessage.getApplicationId();
        this.moduleId = noticeMessage.getModuleId();
        this.optMethod = noticeMessage.getOptMethod();
        this.relOptTag = noticeMessage.getOptTag();
        this.extraParams  = noticeMessage.getExtraParams();
    }
}
