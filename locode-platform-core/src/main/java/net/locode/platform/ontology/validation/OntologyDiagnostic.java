package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;

/**
 * 本体诊断：与 document/ontology/Description/diagnostics.md §1 DTO 契约一致。
 * 后端、MCP 和前端对同一诊断显示相同 code/path，不做二次封装。
 */
@Data
@Schema(title = "本体诊断")
public class OntologyDiagnostic implements Serializable {

    private static final long serialVersionUID = 1L;

    public static final String SEVERITY_ERROR = "error";
    public static final String SEVERITY_WARNING = "warning";
    public static final String SEVERITY_INFO = "info";

    @Schema(title = "严重级别", description = "error 阻断相关确认；warning 提示待复核")
    private String severity;

    @Schema(title = "错误码", description = "ONT-{族}-{序号}，定稿后不复用、不改义")
    private String code;

    @Schema(title = "定义内 JSON 路径", description = "如 objects.order.properties.status")
    private String path;

    @Schema(title = "来源文件ID")
    private String fileId;

    @Schema(title = "来源文件内路径")
    private String localPath;

    @Schema(title = "诊断描述")
    private String message;

    @Schema(title = "产生诊断的校验器")
    private JSONObject source;

    @Schema(title = "关联来源工件")
    private JSONArray related;

    @Schema(title = "修复建议", description = "含登记的 autofix 时前端显示自动修复按钮")
    private JSONArray suggestions;

    public OntologyDiagnostic() {
    }

    public OntologyDiagnostic(String severity, String code, String path, String message, String validatorName) {
        this.severity = severity;
        this.code = code;
        this.path = path;
        this.message = message;
        this.source = new JSONObject()
                .fluentPut("kind", "validator")
                .fluentPut("name", validatorName);
    }

    /** 追加关联来源工件 */
    public OntologyDiagnostic addRelated(String kind, String id) {
        if (this.related == null) {
            this.related = new JSONArray();
        }
        this.related.add(new JSONObject().fluentPut("kind", kind).fluentPut("id", id));
        return this;
    }

    /** 追加修复建议（autofix 为登记的自动修复动作 ID，可为 null） */
    public OntologyDiagnostic addSuggestion(String label, String autofix, JSONObject params) {
        if (this.suggestions == null) {
            this.suggestions = new JSONArray();
        }
        JSONObject suggestion = new JSONObject().fluentPut("label", label);
        if (autofix != null) {
            suggestion.put("autofix", autofix);
        }
        if (params != null) {
            suggestion.put("params", params);
        }
        this.suggestions.add(suggestion);
        return this;
    }
}
