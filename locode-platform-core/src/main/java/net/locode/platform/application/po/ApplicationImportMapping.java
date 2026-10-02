package net.locode.platform.application.po;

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

/** 成功导入事务保存的 typed 来源映射；不保存正文、运行数据或资源凭据。 */
@Data
@Entity
@Table(name = "F_APPLICATION_IMPORT_MAPPING")
@Schema(title = "项目对象来源映射")
public class ApplicationImportMapping implements Serializable {
    @Serial private static final long serialVersionUID = 1L;

    public static final String MODE_CREATED = "CREATED";
    public static final String MODE_BOUND = "BOUND";

    @Id
    @Column(name = "MAPPING_ID", length = 22)
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String mappingId;
    @Column(name = "TARGET_TOP_UNIT", length = 32)
    private String targetTopUnit;
    @Column(name = "TARGET_APPLICATION_ID", length = 32)
    private String targetApplicationId;
    @Column(name = "TARGET_PROJECT_IDENTITY", length = 22)
    private String targetProjectIdentity;
    @Column(name = "SOURCE_PROJECT_IDENTITY", length = 22)
    private String sourceProjectIdentity;
    @Column(name = "OBJECT_KIND", length = 32)
    private String objectKind;
    @Column(name = "PORTABLE_KEY", length = 128)
    private String portableKey;
    @Column(name = "SOURCE_KEY_JSON")
    private String sourceKeyJson;
    @Column(name = "TARGET_ID", length = 128)
    private String targetId;
    @Column(name = "TARGET_KEY_JSON")
    private String targetKeyJson;
    @Column(name = "MAPPING_MODE", length = 16)
    private String mappingMode;
    @Column(name = "LAST_SOURCE_DIGEST", length = 64)
    private String lastSourceDigest;
    @Column(name = "LAST_IMPORTED_TARGET_DIGEST", length = 64)
    private String lastImportedTargetDigest;
    @Column(name = "LAST_OPERATION_ID", length = 22)
    private String lastOperationId;
    @Column(name = "CREATE_TIME")
    private Date createTime;
    @Column(name = "LAST_UPDATE_TIME")
    private Date lastUpdateTime;
}
