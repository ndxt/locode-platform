package net.locode.platform.pm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;
import java.util.Date;

@Data
@Schema(title = "本人问题反馈修改请求", description = "仅修改标题、正文、优先级和截止时间，保持原模板及任务管理字段")
public class IssueFeedbackUpdateRequest implements Serializable {

    private static final long serialVersionUID = 1L;

    @Schema(title = "问题标题", requiredMode = Schema.RequiredMode.REQUIRED)
    private String taskTitle;

    @Schema(title = "问题 Markdown 正文")
    private String taskContent;

    @Schema(title = "优先级", description = "A、B、C、D、E，默认 C")
    private String taskPriority;

    @Schema(title = "截止时间")
    private Date deadlineTime;
}
