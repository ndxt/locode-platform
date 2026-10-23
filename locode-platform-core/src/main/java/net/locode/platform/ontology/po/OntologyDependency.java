package net.locode.platform.ontology.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serializable;

/**
 * 本体依赖索引：本体元素与来源工件的双向依赖，支撑影响分析与漂移检测；
 * 发布时全量重建，仅保留最新版本（历史版本无读取者，可从快照重新发布再生）。
 */
@Data
@Entity
@Table(name = "F_ONTOLOGY_DEPENDENCY")
@Schema(title = "本体依赖索引")
public class OntologyDependency implements Serializable {

    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "ONTOLOGY_ID")
    @Schema(title = "本体ID")
    private String ontologyId;

    @Id
    @Column(name = "VERSION")
    @Schema(title = "发布版本号")
    private Integer version;

    @Id
    @Column(name = "FROM_TYPE")
    @Schema(title = "依赖方类型", description = "object/property/link/action/lifecycle/policy/projection")
    private String fromType;

    @Id
    @Column(name = "FROM_ID")
    @Schema(title = "依赖方ID", description = "属性用 objectId.propertyId")
    private String fromId;

    @Id
    @Column(name = "TO_TYPE")
    @Schema(title = "被依赖方类型", description = "table/column/relation/dde-api/workflow/page/valueType/object/action/function/check-rule/requirement")
    private String toType;

    @Id
    @Column(name = "TO_ID")
    @Schema(title = "被依赖方ID", description = "平台真实ID或本体内语义ID")
    private String toId;

    @Id
    @Column(name = "DEPENDENCY_KIND")
    @Schema(title = "依赖种类", description = "source/implementation/reference/policy/projection/requirement")
    private String dependencyKind;

    @Column(name = "REQUIRED_VERSION")
    @Schema(title = "要求的来源版本或内容 hash")
    private String requiredVersion;

    @Column(name = "VERIFICATION_STATE")
    @Schema(title = "验证状态", description = "declared/stale/broken：声明索引不代表已验证工件")
    private String verificationState;
}
