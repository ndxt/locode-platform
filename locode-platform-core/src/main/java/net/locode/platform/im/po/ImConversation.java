package net.locode.platform.im.po;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_im_conversation")
@Schema(title = "IM会话记录表", description="IM历史会话记录表")
public class ImConversation implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "USER_CODE")
    @Schema(title = "会话归属用户")
    private String userCode;

    @Id
    @Column(name = "CONVERSATION_TYPE")
    @Schema(title = "会话类型：C=私聊 G=群聊")
    private String conversationType;

    @Id
    @Column(name = "TARGET_ID")
    @Schema(title = "对方ID：对方 userCode 或 groupId")
    private String targetId;

    @Column(name = "TARGET_NAME")
    @Schema(title = "对方名称")
    private String targetName;

    @Column(name = "LAST_MSG_TIME")
    @Schema(title = "最后消息时间")
    private Date lastMsgTime;

    @Column(name = "LAST_MSG_TYPE")
    @Schema(title = "最后消息类型")
    private String lastMsgType;

    @Column(name = "LAST_MSG_CONTENT")
    @Schema(title = "最后消息内容")
    private String lastMsgContent;

    @Column(name = "UNREAD_COUNT")
    @Schema(title = "未读信息数量")
    private Integer unreadCount;
}
