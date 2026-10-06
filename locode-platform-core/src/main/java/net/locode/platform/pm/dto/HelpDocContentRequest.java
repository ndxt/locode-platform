package net.locode.platform.pm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;

@Data
@Schema(description = "帮助文档正文更新请求")
public class HelpDocContentRequest implements Serializable {
    private static final long serialVersionUID = 1L;

    @Schema(description = "文档正文，空字符串表示清空内容", requiredMode = Schema.RequiredMode.REQUIRED)
    private String docFile;
}
