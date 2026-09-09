package net.locode.platform.ontology.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serializable;

/**
 * 本体动作索引：Agent 工具发现（discoverable）、风险过滤、MCP 暴露；随发布版本重建。
 */
@Data
@Entity
@Table(name = "F_ONTOLOGY_ACTION_INDEX")
@Schema(title = "本体动作索引")
public class OntologyActionIndex implements Serializable {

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
    @Column(name = "ACTION_ID")
    @Schema(title = "动作类型ID")
    private String actionId;

    @Column(name = "TARGET_OBJECT")
    @Schema(title = "目标对象类型ID")
    private String targetObject;

    @Column(name = "GROUP_ID")
    @Schema(title = "所属分组ID")
    private String groupId;

    @Column(name = "KIND")
    @Schema(title = "动作种类", description = "query/command/function-backed")
    private String kind;

    @Column(name = "RISK")
    @Schema(title = "风险等级", description = "read/proposal/reversible-write/approval/irreversible-write")
    private String risk;

    @Column(name = "IMPLEMENTATION_TYPE")
    @Schema(title = "实现类型", description = "dde-api/workflow/metaobject/function")
    private String implementationType;

    @Column(name = "DISCOVERABLE")
    @Schema(title = "是否对 AI/Agent 可发现", description = "Y/N")
    private String discoverable;

    @Column(name = "EXECUTABLE")
    @Schema(title = "是否允许 Agent 执行", description = "Y/N，高风险默认 N")
    private String executable;
}
