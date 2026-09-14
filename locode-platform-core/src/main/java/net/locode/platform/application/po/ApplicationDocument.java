package net.locode.platform.application.po;

import com.centit.support.security.Md5Encoder;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import lombok.Getter;
import lombok.AccessLevel;
import net.locode.platform.framework.dictionary.DictionaryMap;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

/**
 * 应用设计文档：需求描述、ER 设计、工作区状态、应用地图、测试统计等设计期大字段内容的独立存储。
 * 普通文档使用稳定 UUID；系统单例按应用和类型生成确定性主键。
 */
@Data
@Entity
@Table(name = "F_APPLICATION_DOCUMENT")
@Schema(title = "应用设计文档")
public class ApplicationDocument implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /** 开发计划文档（普通文件markdown格式，可多份） */
    public static final String DOC_TYPE_DEVELOP_PLAN = "plan";
    /** 需求文档（普通文件 markdown格式，可多份） */
    public static final String DOC_TYPE_REQUIREMENT = "requirement";
    /** ER 设计文档（普通文件， json格式，可多份） */
    public static final String DOC_TYPE_TABLE_DESIGN = "tableDesign";
    /** 工作区同步状态（应用级，json格式，单例） */
    public static final String DOC_TYPE_WORKSPACE = "workspace";
    /** 应用地图草稿与基线（应用级，单例） */
    public static final String DOC_TYPE_APPLICATION_MAP = "applicationMap";
    /** 测试中心统计索引（应用级，，单例） */
    public static final String DOC_TYPE_TEST_STATS = "testStats";
    /** 业务本体草稿（模块级；默认文档存顶层定义，按组拆分的命名文档 DOC_NAME=groupId） */
    public static final String DOC_TYPE_ONTOLOGY = "ontology";

    @Id
    @Column(name = "DOC_ID")
    @Schema(title = "文档ID", description = "普通文档 UUID32；系统单例由应用ID和类型确定")
    private String docId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID")
    private String applicationId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块ID", description = "可为空，不参与文档身份或文件目录")
    private String moduleId;

    @Column(name = "DOC_TYPE")
    @Schema(title = "文档类型", description = "plan/requirement/tableDesign/workspace/applicationMap/testStats/ontology，后续扩展")
    private String docType;

    @Column(name = "DOC_NAME")
    @Schema(title = "文档名称", description = "可变更；普通文档可多份，系统单例名称为空")
    private String docName;

    @Column(name = "DOC_SUMMARY")
    @Schema(title = "文档摘要")
    private String docSummary;

    @Basic(fetch = FetchType.LAZY)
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

    @Column(name = "IS_DELETED")
    @Schema(title = "是否逻辑删除", description = "T：已删除，F：正常")
    @Getter(AccessLevel.NONE)
    private Boolean deleted = false;

    @Column(name = "CREATOR")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    public Boolean isDeleted() {
        return deleted;
    }

    public static String buildSingletonDocId(String applicationId, String docType) {
        if (!isSingletonDocType(docType)) {
            throw new IllegalArgumentException("普通文档必须使用 UUID 主键");
        }
        return Md5Encoder.encode((applicationId + "/" + docType)
            .getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    /**
     * 是否为单例文档类型：workspace/applicationMap/testStats 只允许无名默认文档（DOC_NAME 恒为空）；
     * plan/requirement/tableDesign 允许多份文档，按稳定 DOC_ID 区分。
     */
    public static boolean isSingletonDocType(String docType) {
        return DOC_TYPE_WORKSPACE.equals(docType)
                || DOC_TYPE_APPLICATION_MAP.equals(docType)
                || DOC_TYPE_TEST_STATS.equals(docType);
    }

}
