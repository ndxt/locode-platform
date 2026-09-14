package net.locode.platform.ontology.controller;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.ontology.validation.OntologyJsonSchema;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;

/** Machine-readable M3 ontology contract catalog backed by the canonical validation schema. */
@Tag(name = "业务本体元数据接口", description = "本体 JSON Schema 及主要元素契约")
@Controller
@RequestMapping("/app/ontology/meta")
public class OntologyMetaController {

    @Operation(summary = "获取本体完整 JSON Schema", description = "与服务端结构校验使用同一份规范")
    @GetMapping("/schema")
    @WrapUpResponseBody
    public JSONObject schema() {
        return OntologyJsonSchema.document();
    }

    @Operation(summary = "获取业务对象契约")
    @GetMapping("/object-types")
    @WrapUpResponseBody
    public JSONObject objectTypes() {
        return fragment("objects", "objectType");
    }

    @Operation(summary = "获取动作契约")
    @GetMapping("/actions")
    @WrapUpResponseBody
    public JSONObject actions() {
        return fragment("actions", "actionType");
    }

    @Operation(summary = "获取函数契约")
    @GetMapping("/functions")
    @WrapUpResponseBody
    public JSONObject functions() {
        return fragment("functions", "functionDef");
    }

    @Operation(summary = "获取策略契约")
    @GetMapping("/policies")
    @WrapUpResponseBody
    public JSONObject policies() {
        return fragment("policies", "policy");
    }

    private JSONObject fragment(String rootProperty, String definition) {
        JSONObject schema = OntologyJsonSchema.document();
        return new JSONObject()
                .fluentPut("schemaId", schema.getString("$id"))
                .fluentPut("rootProperty", rootProperty)
                .fluentPut("rootSchema", schema.getJSONObject("properties").getJSONObject(rootProperty))
                .fluentPut("definitionName", definition)
                .fluentPut("definition", schema.getJSONObject("$defs").getJSONObject(definition))
                .fluentPut("definitions", schema.getJSONObject("$defs"));
    }
}
