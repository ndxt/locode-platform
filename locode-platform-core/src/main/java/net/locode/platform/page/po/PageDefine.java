package net.locode.platform.page.po;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Data;
import lombok.Getter;

import java.util.Date;

@Data
@Entity
@Table(name = "f_page_define")
@Schema(title = "页面模型（自定义表单），运行环境中的页面定义")
public class PageDefine {

    @Id
    @Column(name = "page_id")
    @Schema(title = "页面id")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String pageId;

    @Column(name = "page_Name")
    @Schema(title = "页面名称")
    private String pageName;

    @Column(name = "module_ID")
    @Schema(title = "所属业务ID", description = "所属业务")
    private String moduleId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "应用id", description = "应用id")
    private String applicationId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "租户(顶级)机构")
    private String topUnit;

    @Column(name = "Model_Comment")
    @Schema(title = "注释", description = "注释")
    private String modelComment;

    @Column(name = "APP_PAGE_DEFINITION")
    @Schema(title = "移动页面json")
    @Basic(fetch = FetchType.LAZY)
    @JSONField(serializeFeatures = JSONWriter.Feature.WriteMapNullValue)
    private JSONObject appPageDefinition;

    @Column(name = "PAGE_DEFINITION")
    @Schema(title = "页面定义json")
    @Basic(fetch = FetchType.LAZY)
    @JSONField(serializeFeatures = JSONWriter.Feature.WriteMapNullValue)
    private JSONObject pageDefinition;

    @Column(name = "DATA_STRUCTURE")
    @Schema(title = "数据结构和通用的函数", description = "数据结构和通用的函数")
    @Basic(fetch = FetchType.LAZY)
    @JSONField(serializeFeatures = JSONWriter.Feature.WriteMapNullValue)
    private JSONObject dataStructure;

    @Column(name = "publish_time")
    @Schema(title = "发布时间", description = "发布时间")
    private Date publishTime;

    @Column(name = "PAGE_TAG")
    @Schema(title = "页面标签")
    private String pageTag;

    @Column(name = "IS_DELETED")
    @Schema(title = "是否逻辑删除，T：删除，F：启用（默认）", description = "是否逻辑删除，T：禁用，F：启用（默认）")
    @Getter(AccessLevel.NONE)
    private Boolean deleted;

    @Column(name = "SOURCE_ID")
    @Schema(title = "源追溯ID")
    private String sourceId;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    public PageDefine(){
        deleted = false;
    }

    public Boolean isDeleted() {
        return deleted;
    }

    public void copyForm(PageDraft pageDraft) {
        this.setPageName(pageDraft.getPageName());
        this.setModuleId(pageDraft.getModuleId());
        this.setApplicationId(pageDraft.getApplicationId());
        this.setTopUnit(pageDraft.getTopUnit());
        this.setModelComment(pageDraft.getModelComment());
        this.setAppPageDefinition(copyJson(pageDraft.getAppPageDefinition()));
        this.setPageDefinition(copyJson(pageDraft.getPageDefinition()));
        this.setDataStructure(copyJson(pageDraft.getDataStructure()));
        this.setPageTag(pageDraft.getPageTag());
        this.setSourceId(pageDraft.getSourceId());
        this.setLastUpdateTime(DatetimeOpt.currentUtilDate());
    }

    private static JSONObject copyJson(JSONObject value) {
        return value == null ? null : JSON.parseObject(JSON.toJSONString(value,
                JSONWriter.Feature.WriteMapNullValue));
    }
}
