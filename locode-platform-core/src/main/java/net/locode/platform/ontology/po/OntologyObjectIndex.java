package net.locode.platform.ontology.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serializable;

/**
 * 本体对象索引：随发布版本重建，只做查询加速与来源反查，不产生另一套语义真相。
 */
@Data
@Entity
@Table(name = "F_ONTOLOGY_OBJECT_INDEX")
@Schema(title = "本体对象索引")
public class OntologyObjectIndex implements Serializable {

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
    @Column(name = "OBJECT_ID")
    @Schema(title = "对象类型ID")
    private String objectId;

    @Column(name = "GROUP_ID")
    @Schema(title = "所属分组ID", description = "未分组为空")
    private String groupId;

    @Column(name = "LABEL")
    @Schema(title = "对象显示名")
    private String label;

    @Column(name = "KEY_PROPERTY")
    @Schema(title = "对象键属性（首个）")
    private String keyProperty;

    @Column(name = "SOURCE_TYPE")
    @Schema(title = "主来源类型", description = "table/dde-api/workflow/page/manual")
    private String sourceType;

    @Column(name = "SOURCE_ID")
    @Schema(title = "主来源ID（如 tableId）")
    private String sourceId;

    @Column(name = "STATE")
    @Schema(title = "来源状态", description = "verified/inferred/stale/broken")
    private String state;

    @Column(name = "CONTENT_HASH")
    @Schema(title = "对象定义片段 hash")
    private String contentHash;
}
