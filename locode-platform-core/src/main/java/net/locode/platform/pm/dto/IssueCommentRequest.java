package net.locode.platform.pm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
@Schema(title = "Issue 评论请求")
public class IssueCommentRequest {

    @Schema(title = "评论 Markdown 内容", requiredMode = Schema.RequiredMode.REQUIRED)
    private String content;
}
