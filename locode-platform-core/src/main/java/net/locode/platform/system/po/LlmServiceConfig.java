package net.locode.platform.system.po;

import com.alibaba.fastjson2.annotation.JSONField;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.Data;
import lombok.ToString;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

/**
 * 租户的大模型服务配置。同一租户可按供应商存多行，主键为租户 + 供应商。
 * 平台级配置只来自应用配置文件或环境变量，不进入本表。个人密钥不进入本表。
 */
@Data
@Entity
@Table(name = "F_LLM_SERVICE_CONFIG")
@IdClass(LlmServiceConfigId.class)
@Schema(title = "租户大模型服务配置")
public class LlmServiceConfig implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    public static final String SOURCE_PLATFORM = "PLATFORM";
    public static final String SOURCE_TENANT = "TENANT";
    public static final String UNCONFIGURED = "LLM_SERVICE_UNCONFIGURED";
    public static final int DEFAULT_ROW = 1;
    public static final int NOT_DEFAULT_ROW = 0;

    @Id
    @Column(name = "TOP_UNIT", length = 32)
    @Schema(title = "租户代码")
    private String topUnit;

    @Id
    @Column(name = "PROVIDER", length = 64)
    @Schema(title = "供应商标识")
    private String provider;

    @Column(name = "BASE_URL", length = 512)
    @Schema(title = "服务根地址")
    private String baseUrl;

    @Column(name = "API_FORMAT", length = 16)
    @Schema(title = "接口格式", description = "openai 或 anthropic")
    private String apiFormat;

    @Column(name = "API_KEY_CIPHER", length = 400)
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

    @Column(name = "IS_DEFAULT", nullable = false)
    @Schema(title = "是否为该租户默认服务", description = "1 是，0 否。同租户至多一条为 1")
    private Integer isDefault;

    @Column(name = "LAST_UPDATOR", length = 32)
    @Schema(title = "最后更新人")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;
}
