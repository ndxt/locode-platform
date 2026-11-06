package net.locode.platform.system.po;

import com.alibaba.fastjson2.annotation.JSONField;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import lombok.ToString;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

/**
 * 平台或租户的大模型服务配置。个人密钥不进入本表。
 * 平台级使用固定归属 {@link #PLATFORM_OWNER}，与系统租户 {@code system} 的租户级配置分开。
 */
@Data
@Entity
@Table(name = "F_LLM_SERVICE_CONFIG")
@Schema(title = "大模型服务配置")
public class LlmServiceConfig implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    public static final String SCOPE_PLATFORM = "P";
    public static final String SCOPE_TENANT = "T";
    /** 平台级行的归属占位。不是租户代码，不能当作 topUnit 传入租户接口。 */
    public static final String PLATFORM_OWNER = "PLATFORM";
    public static final String SOURCE_PLATFORM = "PLATFORM";
    public static final String SOURCE_TENANT = "TENANT";
    public static final String UNCONFIGURED = "LLM_SERVICE_UNCONFIGURED";

    @Id
    @Column(name = "CONFIG_ID", length = 22)
    @Schema(title = "配置ID")
    private String configId;

    @Column(name = "CONFIG_SCOPE", length = 1)
    @Schema(title = "配置范围", description = "P 平台，T 租户")
    private String configScope;

    @Column(name = "TOP_UNIT", length = 32)
    @Schema(title = "归属", description = "租户代码；平台级固定为 PLATFORM")
    private String topUnit;

    @Column(name = "PROVIDER", length = 64)
    @Schema(title = "供应商标识")
    private String provider;

    @Column(name = "BASE_URL", length = 512)
    @Schema(title = "服务根地址")
    private String baseUrl;

    @Column(name = "API_FORMAT", length = 16)
    @Schema(title = "接口格式", description = "openai 或 anthropic")
    private String apiFormat;

    @Column(name = "API_KEY_CIPHER")
    @Schema(hidden = true)
    @JSONField(serialize = false)
    @ToString.Exclude
    private String apiKeyCipher;

    @Column(name = "DEFAULT_MODEL", length = 128)
    @Schema(title = "默认模型")
    private String defaultModel;

    @Column(name = "MODELS_JSON", length = 4000)
    @Schema(title = "可选模型列表JSON")
    private String modelsJson;

    @Column(name = "LAST_UPDATOR", length = 32)
    @Schema(title = "最后更新人")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;
}
