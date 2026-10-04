package net.locode.platform.dde.vo;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.List;

/**
 * 接口文档展示数据（ApiDocView）。
 * <p>
 * 见 document/dde/Description/doc-mcp/02-openapi-document-spec.md §4。扁平、易渲染，前端自研组件直接消费。
 * 不依赖 OpenAPI 合规；展示规则（gateway/run 各司其职）见 02 §3.2。
 */
@Data
@Schema(title = "接口文档展示数据（ApiDocView）")
public class ApiDocView {

    @Schema(title = "接口ID")
    private String optApiId;

    @Schema(title = "操作名称")
    private String optName;

    @Schema(title = "操作说明")
    private String optDesc;

    @Schema(title = "应用ID")
    private String applicationId;

    @Schema(title = "应用名称")
    private String applicationName;

    @Schema(title = "模块ID")
    private String moduleId;

    @Schema(title = "模块名称")
    private String moduleName;

    @Schema(title = "接口类型 G/P/U/D/T/M/S")
    private String taskType;

    @Schema(title = "HTTP 方法 GET/POST/PUT/DELETE（非 HTTP 接口为 null）")
    private String httpMethod;

    @Schema(title = "路由 URL")
    private String routeUrl;

    @Schema(title = "gateway 调用路径 /dde/gateway/{applicationId}{routeUrl}（保留应用 ID 大小写和完整 routeUrl；文档展示/试调用此，描述附 optApiId）")
    private String gatewayUrl;

    @Schema(title = "run 调用路径 /dde/run/{optApiId}（routeUrl 为空时展示/试调用此；MCP 调用始终用此）")
    private String runUrl;

    @Schema(title = "标签")
    private String apiTag;

    @Schema(title = "参数列表（extProps.params）")
    private JSONArray parameters;

    @Schema(title = "请求体（extProps.requestBody）")
    private JSONObject requestBody;

    @Schema(title = "响应列表（extProps.responses）")
    private JSONArray responses;

    @Schema(title = "桩数据")
    private Object fakeData;

    @Schema(title = "校验告警 C1-C7")
    private List<String> warnings;
}
