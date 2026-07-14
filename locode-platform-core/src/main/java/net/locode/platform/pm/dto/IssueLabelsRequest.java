package net.locode.platform.pm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.List;

@Data
@Schema(title = "Issue 标签请求")
public class IssueLabelsRequest {

    @Schema(title = "自由标签", description = "替换全部标签；标签内不能包含英文逗号")
    private List<String> labels;
}
