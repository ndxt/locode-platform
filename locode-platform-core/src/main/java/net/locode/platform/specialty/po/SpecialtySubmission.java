package net.locode.platform.specialty.po;

import com.alibaba.fastjson2.JSONObject;

import io.swagger.v3.oas.annotations.media.Schema;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import lombok.Data;

import net.locode.platform.framework.dictionary.DictionaryMap;

import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_SPECIALTY_SUBMISSION")
@Schema(title = "项目领域知识投稿单")
public class SpecialtySubmission implements Serializable {
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "SUBMISSION_ID")
    @Schema(title = "本轮投稿单号")
    private String submissionId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "来源应用所属租户")
    private String topUnit;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "来源应用")
    private String applicationId;

    @Column(name = "CREATOR")
    @Schema(title = "创建人")
    @DictionaryMap(value = "userCode", fieldName = "creatorName")
    private String creator;

    @Column(name = "create_time")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "last_updator")
    @Schema(title = "最后编辑人员／申请人")
    @DictionaryMap(value = "userCode", fieldName = "lastUpdatorName")
    private String lastUpdator;

    @Column(name = "REVIEWER")
    @Schema(title = "最新审核人")
    @DictionaryMap(value = "userCode", fieldName = "reviewerName")
    private String reviewer;

    @Column(name = "REVIEW_TIME")
    @Schema(title = "最新审核时间")
    private Date reviewTime;

    @Column(name = "REVIEW_COMMENTS")
    @Schema(title = "最新审核意见")
    private String reviewComments;

    @Column(name = "STATUS_CODE")
    @Schema(title = "申请状态")
    private String statusCode;

    @Column(name = "REVISION_NO")
    @Schema(title = "当前修订")
    private Long revisionNo;

    @Column(name = "MANIFEST_REF")
    @Schema(title = "私有材料清单引用")
    private JSONObject manifestRef;

    @Column(name = "REVIEW_JSON")
    @Schema(title = "逐项审核结果")
    private JSONObject reviewJson;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    /** Per-item decisions share the single receipt recorded on the submission. */
    public JSONObject decisions() {
        return reviewJson.getJSONObject("decisions");
    }
}
