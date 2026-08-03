package net.locode.platform.pm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
@Schema(title = "Issue 状态请求")
public class IssueStateRequest {

    @Schema(title = "状态", description = "O:Open，C:Closed", requiredMode = Schema.RequiredMode.REQUIRED)
    private String taskState;
}
