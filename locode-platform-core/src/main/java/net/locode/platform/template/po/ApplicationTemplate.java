package net.locode.platform.template.po;

import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import lombok.ToString;
import net.locode.platform.framework.dictionary.DictionaryMap;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_application_template")
@Schema(title = "应用模版")
public class ApplicationTemplate implements Serializable {
    public static final String STATUS_APPROVED = "T";

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "TEMPLATE_ID")
    @Schema(title = "模版ID")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String templateId;

    @Column(name = "TEMPLATE_NAME")
    @Schema(title = "模版名称")
    private String templateName;

    @Column(name = "TEMPLATE_TYPE")
    @Schema(title = "模板类型，T 为官方模板，F 为非官方模板")
    private String templateType;

    @Column(name = "TEMPLATE_TAGS")
    @Schema(title = "模版标签", description = "可能有多个标签")
    private String templateTags;

    @Column(name = "PICTURE_FILE_ID")
    @Schema(title = "模版图片文件ID")
    private String pictureFileId;

    @Column(name = "TEMPLATE_MEMO")
    @Schema(title = "模版说明", description = "富文本")
    private String templateMemo;

    @Column(name = "TEMPLATE_STATUS")
    @Schema(title = "模版状态, 已申请 A 、审核通过 T 、 审核不通过 F、 已禁用/失效 D")
    private String templateStatus;

    @Column(name = "CREATOR")
    @Schema(title = "创建人")
    @DictionaryMap(value = "userCode", fieldName = "creatorName")
    private String creator;

    @Column(name = "last_updator")
    @Schema(title = "最后编辑人员/申请人", description = "编辑人员")
    @DictionaryMap(value = "userCode", fieldName = "lastUpdatorName")
    private String lastUpdator;

    @Column(name = "create_time")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "REVIEWER")
    @Schema(title = "审核人")
    @DictionaryMap(value = "userCode", fieldName = "reviewerName")
    private String reviewer;

    @Column(name = "REVIEW_TIME")
    @Schema(title = "审核时间")
    private Date reviewTime;

    @Column(name = "REVIEW_COMMENTS")
    @Schema(title = "评审信息（最新的评审意见）")
    private String reviewComments;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后更新/同步时间")
    private Date lastUpdateTime;

    @Column(name = "REL_APPLICATION_ID")
    @Schema(title = "关联的应用")
    private String relApplicationId;

    @Column(name = "GIT_URL")
    @Schema(title = "git地址")
    private String gitUrl;

    @Column(name = "GIT_ACCESS_TOKEN")
    @JSONField(serialize = false)
    @ToString.Exclude
    @Schema(hidden = true)
    private String gitAccessToken;

    @Column(name = "GIT_INFO_BRANCH")
    @Schema(title = "版本信息git分支，没有就是默认分支")
    private String gitInfoBranch;
}
