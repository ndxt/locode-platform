package net.locode.platform.system.dto;

import com.alibaba.fastjson2.annotation.JSONField;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.ToString;

import java.io.Serial;
import java.io.Serializable;
import java.util.List;
import java.util.Map;

/** 保存租户大模型服务。平台级配置不接受此请求。个人直连密钥不允许通过此请求上传。 */
@Data
@Schema(title = "大模型服务配置保存请求")
public class LlmServiceConfigUpdateRequest implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "供应商标识", requiredMode = Schema.RequiredMode.REQUIRED)
    private String provider;

    @Schema(title = "服务根地址", description = "http 或 https，不能在地址中携带用户名或密码", requiredMode = Schema.RequiredMode.REQUIRED)
    private String baseUrl;

    @Schema(title = "接口格式", description = "openai 或 anthropic，缺省 openai")
    private String apiFormat;

    @Schema(title = "默认模型")
    private String defaultModel;

    @Schema(title = "可选模型")
    private List<String> models;

    @Schema(title = "模型显示名称", description = "仅保存配置中包含的模型 ID 对应的名称")
    private Map<String, String> modelLabels;

    @Schema(title = "是否设为该租户默认服务", description = "true 时取消同租户其他默认。缺省时新建为 false，更新则保持原值")
    private Boolean defaultConfig;

    @Schema(title = "密钥动作", description = "KEEP 保留、REPLACE 替换、CLEAR 清除。缺省时：传入 apiKey 视为 REPLACE，否则 KEEP")
    private String credentialAction;

    @Schema(title = "访问密钥", description = "仅 REPLACE 时提交。响应与日志序列化均不回传")
    @JSONField(serialize = false)
    @ToString.Exclude
    private String apiKey;
}
