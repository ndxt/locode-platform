package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;
import java.util.List;
import java.util.Map;

/** 对外可见的大模型服务配置。密钥只以是否已配置的布尔值出现。 */
@Data
@Schema(title = "大模型服务配置视图")
public class LlmServiceConfigView implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "配置来源", description = "PLATFORM 为应用配置或环境变量，TENANT 为租户表行")
    private String source;

    @Schema(title = "租户代码", description = "平台级配置为空")
    private String topUnit;

    @Schema(title = "是否由页面管理", description = "通过模型设置保存的配置为 true，部署配置为 false")
    private boolean managed;

    @Schema(title = "供应商标识")
    private String provider;

    @Schema(title = "服务根地址")
    private String baseUrl;

    @Schema(title = "接口格式", description = "openai 或 anthropic")
    private String apiFormat;

    @Schema(title = "默认模型")
    private String defaultModel;

    @Schema(title = "可选模型")
    private List<String> models;

    @Schema(title = "模型显示名称", description = "按模型 ID 索引")
    private Map<String, String> modelLabels;

    @Schema(title = "是否已保存密钥", description = "不返回密钥本身")
    private boolean apiKeyConfigured;

    @Schema(title = "是否为当前作用范围的默认服务", description = "对应 IS_DEFAULT。部署配置为 false")
    private boolean defaultConfig;

    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;
}
