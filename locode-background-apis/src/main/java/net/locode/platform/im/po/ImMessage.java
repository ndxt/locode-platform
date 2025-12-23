package net.locode.platform.im.po;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.notification.NoticeMessage;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_im_message")
@Schema(title = "聊天消息")
public class ImMessage implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    @Column(name = "MSG_ID", length = 32)
    @Schema(title = "消息ID")
    private String msgId;

    @NotBlank
    @Size(max = 1)
    @Column(name = "MSG_TYPE", nullable = false, length = 1)
    //description = "chat私聊 group群聊 system系统 read_receipt已读回执 user_online用户上线 user_offline用户下线 error错误")
    @Schema(title = "消息类别", description = "C chat  G Group S 系统通知，E error， R 回执 O online  F offline  ")
    private String msgType;

    @Column(name = "GROUP_ID", length = 32)
    @Schema(title = "群ID", description = "群聊消息时必填，单聊时为空")
    private String groupId;

    @NotBlank
    @Size(max = 32)
    @Column(name = "SENDER", nullable = false, length = 32)
    @Schema(title = "发送人")
    private String sender;

    @Size(max = 300)
    @Column(name = "SENDER_NAME", length = 300)
    @Schema(title = "发送人名称")
    private String senderName;

    @NotBlank
    @Size(max = 32)
    @Column(name = "RECEIVER", nullable = false, length = 32)
    @Schema(title = "接收人")
    private String receiver;

    @NotNull
    @Column(name = "SEND_TIME", nullable = false)
    @Schema(title = "发送时间")
    private Date sendTime;

    @NotBlank
    @Size(max = 1)
    @Column(name = "MSG_STATE", nullable = false, length = 1)
    @Schema(title = "阅读状态", description = "U 未读 R 已读")
    private String msgState;

    @Column(name = "READ_TIME")
    @Schema(title = "阅读时间", description = "阅读时间或者送达时间")
    private Date readTime;

    @Size(max = 32)
    @Column(name = "CONTENT_TYPE", length = 32)
    @Schema(title = "消息内容类型", description = "text文本 json数据 html页面  form表单 image图片 file文件 video视频 audio音频等")
    private String contentType;

    @Size(max = 1000)
    @Column(name = "CONTENT", length = 4000)
    @Schema(title = "消息内容")
    private String content;

    @Size(max = 400)
    @Column(name = "EXTRA_PARAMS")
    @Schema(title = "扩展参数，只有发送系统通知时才有效， msgType = 'S'")
    private String extraParams;

    public NoticeMessage toNoticeMessage() {
        JSONObject extraParams = new JSONObject();
        extraParams.put("msgType", this.getMsgType());
        extraParams.put("msgId", this.getMsgId());
        extraParams.put("extraParams", this.getExtraParams());
        return NoticeMessage.create().typeOf(this.getContentType())
                .subject( this.getSenderName() + " 给您发送了一条消息，请查看")
                .content(this.getContent())
                .tag(this.getMsgId()).topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
                .module("IM").method("sendMessage")
                .application("IM")
                .extParams(extraParams.toJSONString());
    }

    public static JSONObject buildExtraParams(String extraParams) {
        if(StringUtils.isBlank(extraParams)){
            return new JSONObject();
        }
        Object obj = JSON.parse(extraParams);
        if(obj instanceof JSONObject extraJson){
            return extraJson;
        }
        JSONObject extraJson = new JSONObject();
        extraJson.put("extraParams", extraParams);
        return extraJson;
    }

    public static ImMessage fromNoticeMessage(NoticeMessage noticeMessage) {
        ImMessage message = new ImMessage();
        message.setMsgId(UuidOpt.getUuidAsString22());
        message.setMsgType("S");
        message.setSender("system");
        message.setSenderName("系统通知");
        message.setContent(noticeMessage.getMsgContent());
        message.setContentType(noticeMessage.getContentType());
        message.setSendTime(new Date());
        message.setMsgState("U");
        JSONObject extraParams = buildExtraParams(noticeMessage.getExtraParams());
        extraParams.put("topUnit", noticeMessage.getTopUnit());
        extraParams.put("moduleId", noticeMessage.getModuleId());
        extraParams.put("optMethod", noticeMessage.getOptMethod());
        extraParams.put("applicationId", noticeMessage.getApplicationId());
        extraParams.put("optTag", noticeMessage.getOptTag());
        message.setExtraParams(extraParams.toJSONString());
        return message;
    }
}
