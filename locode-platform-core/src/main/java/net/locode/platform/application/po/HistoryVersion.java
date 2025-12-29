package net.locode.platform.application.po;

import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_history_version")
@Schema(title = "历史版本信息")
public class HistoryVersion implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "version_id")
    @Schema(title = "主键id", description = "主键id")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String versionId;

    @Column(name = "relation_id")
    @Schema(title = "关联表id", description = "关联表id")
    private String relationId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "application_id")
    @Schema(title = "业务系统ID", description = "应用id")
    private String applicationId;

    @Column(name = "content_type")
    @Schema(title = "类型 W：工作流 P：页面设计  I ：api网关; D 文档", description = "W：工作流 P：页面设计  I ：api网关; D 文档")
    private String type;

    @Column(name = "version_sha")
    @Schema(title = "版本校验码")
    private String versionSha;

    @Basic(fetch = FetchType.LAZY)
    @Column(name = "content")
    @Schema(title = "内容", description = "内容")
    private String content;

    @Column(name = "version_tag")
    @Schema(title = "标签", description = "标签")
    private String versionTag;

    @Column(name = "version_memo")
    @Schema(title = "备注", description = "备注")
    private String versionMemo;

    @Column(name = "create_time")
    @Schema(title = "提交时间", description = "提交时间")
    private Date createTime;

    @Column(name = "creator")
    @Schema(title = "提交人", description = "提交人")
    private String creator;

}
