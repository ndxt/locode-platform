package net.locode.platform.im.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;
import java.util.List;

@Data
public class CreateImGroupRequest implements Serializable {
    private static final long serialVersionUID = 1L;

    @Schema(description = "普通群所属租户")
    private String topUnit;

    @Schema(description = "普通群名称")
    private String groupName;

    @Schema(description = "群公告")
    private String groupNotice;

    @Schema(description = "可选的初始成员账号，创建者自动加入")
    private List<String> userCodes;
}
