package net.locode.platform.pm.po;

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
@Table(name = "F_HELP_DOC")
@Schema(title = "帮助文件信息")
public class HelpDoc implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "DOC_ID")
    @Schema(title = "文档ID", description = "文档ID")
    private String docId;

    @Column(name = "CATALOG_ID")
    @Schema(title = "类别ID", description = "类别ID")
    private String catalogId;

    @Column(name = "DOC_TITLE")
    @Schema(title = "文档标题", description = "文档标题")
    private String docTitle;

    @Column(name = "DOC_LEVEL")
    @Schema(title = "文档层级", description = "文档层级")
    private Integer docLevel;

    @Column(name = "DOC_PATH")
    @Schema(title = "文档路径", description = "文档路径")
    private String docPath;

    @Column(name = "DOC_FILE")
    @Schema(title = "富文本 CLOB", description = "副文本 CLOB")
    private String docFile;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID", description = "业务系统ID")
    private String applicationId;

    @Column(name = "OPT_ID")
    @Schema(title = "模块，或者表", description = "模块，或者表")
    private String optId;

    @Column(name = "OPT_Method")
    @Schema(title = "方法，或者字段", description = "方法，或者字段")
    private String optMethod;

    @Column(name = "OWNER_USER")
    @Schema(title = "归属人员 null， 他有管理权", description = "归属人员 null， 他有管理权")
    private String ownerUser;

    @Column(name = "OPEN_EDIT")
    @Schema(title = "是否开放编辑，默认为true", description = "是否开放编辑，默认为true")
    private String openEdit;

    @Column(name = "PREV_DOCID")
    @Schema(title = "上一个文档ID", description = "上一个文档ID")
    private String prevDocid;

    @Column(name = "order_ind")
    @Schema(title = "顺序ID")
    private Integer orderInd;

    @Column(name = "updator")
    @Schema(title = "编辑人员", description = "编辑人员")
    private String updator;

    @Column(name = "last_update_time")
    @Schema(title = "编辑时间", description = "编辑时间")
    private Date lastUpdateTime;
}
