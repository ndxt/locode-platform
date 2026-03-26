package net.locode.platform.application.po;

import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_version_merge_task")
@Schema(title = "版本合并任务列表")
public class VersionMergeTask implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "APP_VERSION_ID")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    @Schema(title = "版本id", description = "版本id")
    private String appVersionId;

    @Column(name = "relation_ID")
    @Schema(title = "关联表ID", description = "关联表ID")
    private String relationId;

    @Column(name = "object_type")
    @Schema(title = "对象类型", description = "对象类型")
    private String objectType;

    @Column(name = "history_ID")
    @Schema(title = "历史版本", description = "历史版本")
    private String historyId;

    @Column(name = "merge_type")
    @Schema(title = "合并类型", description = "合并类型")
    private String mergeType;

    @Column(name = "merge_time")
    @Schema(title = "创建时间", description = "创建时间")
    private Date mergeTime;

    @Column(name = "merge_status")
    @Schema(title = "合并状态", description = "合并状态")
    private String mergeStatus;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间", description = "最后更新时间")
    private Date lastUpdateTime;

    @Column(name = "update_user")
    @Schema(title = "最后更新人", description = "最后更新人")
    private String updateUser;

    @Column(name = "merge_desc")
    @Schema(title = "合并说明", description = "合并说明")
    private String mergeDesc;
}
