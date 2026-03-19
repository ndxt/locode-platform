package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Schema(name = "ThirdUserInfoDto", description = "第三方用户信息")
public class ThirdUserInfoDto implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "平台类型")
    private String platform;

    @Schema(title = "用户唯一标识", description = "openId或unionId")
    private String openId;

    @Schema(title = "UnionId", description = "跨应用唯一标识")
    private String unionId;

    @Schema(title = "昵称")
    private String nickname;

    @Schema(title = "头像URL")
    private String avatarUrl;

    @Schema(title = "性别", description = "1男 2女 0未知")
    private Integer gender;

    @Schema(title = "手机号", description = "部分平台支持")
    private String mobile;

    @Schema(title = "邮箱", description = "部分平台支持")
    private String email;

    @Schema(title = "原始数据")
    private String rawData;
}
