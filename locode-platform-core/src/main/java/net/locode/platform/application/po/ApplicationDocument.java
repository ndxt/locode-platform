package net.locode.platform.application.po;

import com.centit.support.security.Md5Encoder;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dictionary.DictionaryMap;
import org.apache.commons.lang3.StringUtils;

import java.io.Serializable;
import java.util.Date;

/**
 * 应用设计文档：需求描述、ER 设计、工作区状态、应用地图、测试统计等设计期大字段内容的独立存储。
 * DOC_ID 为确定性主键：MD5(APPLICATION_ID/MODULE_ID/DOC_TYPE/DOC_NAME)，创建时计算，不随 DOC_NAME 变更。
 */
@Data
@Entity
@Table(name = "F_APPLICATION_DOCUMENT")
@Schema(title = "应用设计文档")
public class ApplicationDocument implements Serializable {

    private static final long serialVersionUID = 1L;

    /** 需求描述（应用级或模块级，单例） */
    public static final String DOC_TYPE_REQUIREMENT = "requirement";
    /** 模块 ER 设计（模块级，单例） */
    public static final String DOC_TYPE_TABLE_DESIGN = "tableDesign";
    /** 工作区同步状态（应用级，单例） */
    public static final String DOC_TYPE_WORKSPACE = "workspace";
    /** 应用地图草稿与基线（应用级，单例） */
    public static final String DOC_TYPE_APPLICATION_MAP = "applicationMap";
    /** 测试中心统计索引（应用级，单例） */
    public static final String DOC_TYPE_TEST_STATS = "testStats";
    /** 业务本体草稿（模块级；默认文档存顶层定义，按组拆分的命名文档 DOC_NAME=groupId） */
    public static final String DOC_TYPE_ONTOLOGY = "ontology";

    @Id
    @Column(name = "DOC_ID")
    @Schema(title = "文档ID", description = "MD5(APPLICATION_ID/MODULE_ID/DOC_TYPE/DOC_NAME)，创建时生成")
    private String docId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID")
    private String applicationId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块ID", description = "等于 APPLICATION_ID 时表示应用本身的文档")
    private String moduleId;

    @Column(name = "DOC_TYPE")
    @Schema(title = "文档类型", description = "requirement/tableDesign/workspace/applicationMap/testStats，后续扩展")
    private String docType;

    @Column(name = "DOC_NAME")
    @Schema(title = "文档名称", description = "可变更；单例类型为空，未来同类型多文档时区分用")
    private String docName;

    @Column(name = "DOC_SUMMARY")
    @Schema(title = "文档摘要")
    private String docSummary;

    @Column(name = "DOC_CONTENT")
    @Schema(title = "文档内容")
    private String docContent;

    @Column(name = "LAST_UPDATOR")
    @Schema(title = "最后更新人")
    @DictionaryMap(value = "userCode", fieldName = "lastUpdatorName")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    /**
     * 计算确定性文档ID：MD5(APPLICATION_ID/MODULE_ID/DOC_TYPE/DOC_NAME)，DOC_NAME 为空按空串参与。
     * 与迁移 SQL 中 MySQL MD5(CONCAT_WS('/', ...)) 口径一致。
     */
    public static String buildDocId(String applicationId, String moduleId, String docType, String docName) {
        return Md5Encoder.encode(String.join("/",
                StringUtils.defaultString(applicationId),
                StringUtils.defaultString(moduleId),
                StringUtils.defaultString(docType),
                StringUtils.defaultString(docName)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    /**
     * 是否为单例文档类型：workspace/applicationMap/testStats 只允许无名默认文档（DOC_NAME 恒为空）；
     * requirement/tableDesign 允许按 DOC_NAME 区分的多份文档。
     */
    public static boolean isSingletonDocType(String docType) {
        return DOC_TYPE_WORKSPACE.equals(docType)
                || DOC_TYPE_APPLICATION_MAP.equals(docType)
                || DOC_TYPE_TEST_STATS.equals(docType);
    }

    /**
     * 是否为应用级文档：MODULE_ID 等于 APPLICATION_ID
     */
    public boolean isApplicationLevel() {
        return StringUtils.equals(applicationId, moduleId);
    }
}
