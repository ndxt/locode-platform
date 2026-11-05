package net.locode.platform.ontology.po;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.annotation.JSONField;
import com.alibaba.fastjson2.writer.ObjectWriter;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serializable;
import java.lang.reflect.Type;
import java.util.Date;

/**
 * 本体发布快照：每次发布一行，不可变。
 * DEFINITION_JSON 为合并模块全部 ontology 设计文档后的完整定义（locode.business-ontology/v1）。
 * 存储方案见 document/ontology/Description/contracts.md §3。
 */
@Data
@Entity
@Table(name = "F_ONTOLOGY_DEFINE")
@Schema(title = "本体发布快照")
public class OntologyDefine implements Serializable {

    private static final long serialVersionUID = 1L;

    public static final String PUBLISH_STATE_PUBLISHED = "published";
    public static final String PUBLISH_STATE_DEPRECATED = "deprecated";

    @Id
    @Column(name = "ONTOLOGY_ID")
    @Schema(title = "本体ID", description = "范围派生ID，语义slug保留在JSON中")
    private String ontologyId;

    @Id
    @Column(name = "VERSION")
    @Schema(title = "发布版本号", description = "从 1 递增")
    private Integer version;

    @Column(name = "TOP_UNIT")
    @Schema(title = "租户ID")
    private String topUnit;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID")
    private String applicationId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块ID", description = "应用级共享本体使用当前应用实际通用模块ID")
    private String moduleId;

    @Column(name = "PUBLISH_STATE")
    @Schema(title = "发布状态", description = "published/deprecated")
    private String publishState;

    @Column(name = "DEFINITION_JSON")
    @Schema(title = "合并后的完整本体定义 JSON")
    @JSONField(serializeUsing = DefinitionJsonWriter.class)
    private JSONObject definitionJson;

    @Column(name = "DEPENDENCY_HASH")
    @Schema(title = "发布时来源工件版本依赖 hash")
    private String dependencyHash;

    @Column(name = "SOURCE_DRAFT_ID")
    @Schema(title = "来源草稿主文档 DOC_ID（顶层定义文档）")
    private String sourceDraftId;

    @Column(name = "PUBLISHED_BY")
    @Schema(title = "发布人")
    private String publishedBy;

    @Column(name = "PUBLISH_TIME")
    @Schema(title = "发布时间")
    private Date publishTime;

    /** Fastjson field features do not propagate to nested maps; scope the writer feature to this definition. */
    public static final class DefinitionJsonWriter implements ObjectWriter<JSONObject> {
        @Override
        public void write(JSONWriter writer, Object value, Object fieldName, Type fieldType, long features) {
            boolean writeNulls = (writer.getFeatures() & JSONWriter.Feature.WriteMapNullValue.mask) != 0;
            writer.config(JSONWriter.Feature.WriteMapNullValue, true);
            try { writer.writeAny(value); }
            finally { writer.config(JSONWriter.Feature.WriteMapNullValue, writeNulls); }
        }
    }
}
