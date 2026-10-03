package net.locode.platform.application.po;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import lombok.ToString;
import net.locode.platform.framework.dictionary.DictionaryMap;

import java.util.Date;

@Data
@Entity
@Table(name = "F_APPLICATION_INFO")
@Schema(title = "应用信息对象")
public class ApplicationInfo {

    @Id
    @Column(name = "APPLICATION_ID", length = 32)
    @Schema(title = "业务系统ID")
    @ValueGenerator(strategy = GeneratorType.RANDOM_ID, value = "7:P")
    private String applicationId;

    @Column(name = "APP_NAME")
    @Schema(title = "应用名")
    private String appName;

    @Column(name = "TOP_UNIT")
    @Schema(title = "租户(顶级)机构")
    private String topUnit;

    @Column(name = "APP_STATUS")
    @Schema(title = "应用状态", description = "T-有效/开发中 F-已删除(软删除)")
    private String appStatus;

    @Column(name = "APP_TYPE")
    @Schema(title = "应用类型，S(系统内置业务） L(基于Locode研发的业务) O（外部业务）")
    private String appType;

    @Basic(fetch = FetchType.LAZY)
    @Column(name = "git_config")
    @Schema(hidden = true)
    @JSONField(serialize = false)
    @ToString.Exclude
    private JSONObject gitConfig;

    @Column(name = "PROJECT_IDENTITY", length = 22)
    @Schema(title = "项目稳定身份", accessMode = Schema.AccessMode.READ_ONLY)
    private String projectIdentity;

    @Column(name = "GIT_CONFIG_REVISION")
    @Schema(title = "Git配置修订号", type = "string", accessMode = Schema.AccessMode.READ_ONLY)
    @JSONField(serializeFeatures = JSONWriter.Feature.WriteLongAsString)
    private Long gitConfigRevision;

    @Column(name = "PROJECT_REVISION")
    @Schema(title = "项目内容修订号", type = "string", accessMode = Schema.AccessMode.READ_ONLY)
    @JSONField(serializeFeatures = JSONWriter.Feature.WriteLongAsString)
    private Long projectRevision;

    @Column(name = "GENERATION")
    @Schema(title = "项目写入代数", type = "string", accessMode = Schema.AccessMode.READ_ONLY)
    @JSONField(serializeFeatures = JSONWriter.Feature.WriteLongAsString)
    private Long generation;

    @Column(name = "IM_GROUP_ID")
    @Schema(title = "即时消息用户组")
    private String imGroupId;

    @Column(name = "LOGO_FILE_ID")
    @Schema(title = "LOGO文件")
    private String logoFileId;

    @Basic(fetch = FetchType.LAZY)
    @Column(name = "APP_SET_UP")
    @Schema(title = "应用设置", description = "对应page_flow")
    private JSONObject appSetUp;

    @Column(name = "APPLICATION_DESC")
    @Schema(title = "应用描述")
    private String applicationDesc;

    @Column(name = "CREATOR")
    @Schema(title = "创建人")
    @DictionaryMap(value = "userCode", fieldName = "creatorName")
    private String creator;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "LAST_UPDATOR")
    @Schema(title = "最后修改人")
    @DictionaryMap(value = "userCode", fieldName = "lastUpdatorName")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "修改时间")
    private Date lastUpdateTime;

    @Schema(title = "项目经理", description = "项目经理")
    @Transient
    private String projectManager;

    public ApplicationInfo() {
        appType = "L";
    }

    @JSONField(serialize = false)
    public boolean isPublicApiDoc(){
        if(appSetUp==null) return false;
        return BooleanBaseOpt.castObjectToBoolean(appSetUp.get("publicApiDoc"), false);
    }
}
