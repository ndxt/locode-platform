package net.locode.platform.system.dto;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Schema(name = "QrCodeLoginDto", description = "扫码登录信息")
public class QrCodeLoginDto implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "二维码令牌")
    private String qrToken;

    @Schema(title = "二维码内容", description = "用于生成二维码图片")
    private String qrContent;

    @Schema(title = "状态", description = "PENDING(待扫描)/SCANNED(已扫描)/CONFIRMED(已确认)/EXPIRED(已过期)/CANCELLED(已取消)")
    private String status;

    @Schema(title = "过期时间戳")
    private Long expireTime;

    @Schema(title = "用户信息", description = "确认后返回")
    private JSONObject userInfo;

    @Schema(title = "扫码用户昵称", description = "已扫描时返回")
    private String scannedUserName;
}
