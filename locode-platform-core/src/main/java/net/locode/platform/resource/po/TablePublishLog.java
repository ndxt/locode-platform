package net.locode.platform.resource.po;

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
@Table(name = "f_table_publish_log")
@Schema(title = "表结构发布记录", description="表结构发布记录")
public class TablePublishLog implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "publish_ID")
    @Schema(title = "发布id")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String publishId;

    @Column(name = "service_id")
    @Schema(title = "数据库服务id")
    private String serviceId;

    @Column(name = "Table_ID")
    @Schema(title = "表单主键", description = "表单主键")
    private String tableId;

    @Column(name = "change_Script")
    @Schema(title = "变更脚本")
    private String changeScript;

    @Column(name = "publish_comment")
    @Schema(title = "发布备注")
    private String publishComment;

    @Column(name = "publisher")
    @Schema(title = "发布人")
    private String publisher;

    @Column(name = "publish_time")
    @Schema(title = "发布时间")
    private Date publishTime;
}
