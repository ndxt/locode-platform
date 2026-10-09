package net.locode.platform.pm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
@Schema(title = "Issue 负责人请求")
public class IssueAssigneeRequest {

    @Schema(title = "负责人用户代码", description = "负责人必须是当前项目成员；传空字符串或 null 清空负责人")
    private String userCode;
}
