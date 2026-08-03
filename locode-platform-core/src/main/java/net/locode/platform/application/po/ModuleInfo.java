package net.locode.platform.application.po;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import net.locode.platform.resource.po.MetaRelation;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

@Data
@Entity
@Table(name = "F_MODULE_INFO")
@Schema(title = "业务模块")
public class ModuleInfo {

    @Id
    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块ID")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String moduleId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "归属业务系统")
    private String applicationId;

    @Column(name = "PRE_MODULE_ID")
    @Schema(title = "上级业务模块")
    private String preModuleId;

    @Column(name = "MODULE_NAME")
    @Schema(title = "模块名称")
    private String moduleName;

    @Column(name = "MODULE_TYPE")
    @Schema(title = "模块类别 OCA", description = "业务类别 O:业务模块, C:通用模块, A:菜单模块（应用入口页面） 已废弃的类型 W:流程业务, S:实施业务")
    private String moduleType;

    @Column(name = "PAGE_CODE")
    @Schema(title = "入口页面代码")
    private String pageCode;

    @Column(name = "IS_IN_TOOLBAR")
    @Schema(title = "是否放入工具栏, 是否是菜单")
    private String isInToolbar;

    @Column(name = "ORDER_IND")
    @Schema(title = "业务顺序", description = "这个顺序只需在同一个父业务下排序")
    @OrderBy
    private Long orderInd;

    @Column(name = "Icon_uri")
    @Schema(title = "图标uri", description = "图标uri")
    private String iconUri;

    @Basic(fetch = FetchType.LAZY)
    @Column(name = "REQUIREMENT_DESC")
    @Schema(title = "业务需求描述 MD文件")
    private String requirementDesc;

    /**
     * 字段信息JSON； 在模块的关联关系中添加 是否要同步到元数据的标记 syncMeta
     */
    @Basic(fetch = FetchType.LAZY)
    @Column(name = "TABLE_DESIGN_JSON")
    @Schema(title = "表结构设计")
    private JSONObject tableDesignJson;

    @Column(name = "MODULE_CONFIG")
    @Schema(title = "模块配置信息")
    private JSONObject moduleConfig;

    @Column(name = "MODULE_DESC")
    @Schema(title = "模块描述（备注）")
    private String moduleDesc;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;

    @Column(name = "SOURCE_ID")
    @Schema(title = "导入导出跟踪id")
    private String sourceId;

    public ModuleInfo() {
        moduleType = "O";
    }

    public List<String> extraReferenceTables(String tableType) {
        if(tableDesignJson==null){
            return null;
        }
        List<String> tableIds = new ArrayList<>();
        if (tableType.indexOf('T') >= 0) {
            List<Object> tables = tableDesignJson.getJSONArray("tables");
            if (tables != null) {
                for (Object table : tables) {
                    if (table instanceof JSONObject tableMap) {
                        JSONObject tableInfo = tableMap.getJSONObject("info");
                        if (tableInfo!=null) {
                            tableIds.add(
                                    StringBaseOpt.castObjectToString(tableInfo.get("tableId")));
                        }
                    }
                }
            }
        }

        if (tableType.indexOf('V') >= 0) {
            List<Object> views = tableDesignJson.getJSONArray("views");
            if (views != null) {
                for (Object view : views) {
                    if (view instanceof JSONObject viewMap) {
                        JSONObject viewInfo = viewMap.getJSONObject("info");
                        if (viewInfo != null) {
                            tableIds.add(
                                    StringBaseOpt.castObjectToString(viewInfo.get("viewId")));
                        }
                    }
                }
            }
        }
        return tableIds;
    }

    private String findTableId(String nodeId) {
        List<Object> tables = tableDesignJson.getJSONArray("tables");
        if (tables != null) {
            for (Object table : tables) {
                if (table instanceof JSONObject tableMap) {
                    JSONObject tableInfo = tableMap.getJSONObject("info");
                    JSONObject extInfo = tableMap.getJSONObject("extends");
                    if (tableInfo!=null && extInfo!=null) {
                        if(Strings.CS.equals(extInfo.getString("id"), nodeId)) {
                            return StringBaseOpt.castObjectToString(tableInfo.get("tableId"));
                        }
                    }
                }
            }
        }
        return null;
    }

    public List<MetaRelation> extraReferenceRelations(){
        if(tableDesignJson==null){
            return null;
        }
        List<MetaRelation> relations = new ArrayList<>();
        List<Object> relJsons = tableDesignJson.getJSONArray("relations");
        if(relJsons!=null){
            for(Object rel : relJsons){
                if(rel instanceof JSONObject relMap){
                    JSONObject relInfo = relMap.getJSONObject("info");
                    JSONObject extInfo = relMap.getJSONObject("extends");
                    if (relInfo != null && extInfo != null) {
                        //只获取需要同步的关联关系
                        boolean isSyncMeta = BooleanBaseOpt.castObjectToBoolean(relInfo.get("syncToMetadata"), false);
                        if(isSyncMeta) {
                            MetaRelation relation = new MetaRelation();
                            relation.setParentTableId(findTableId(
                                    StringBaseOpt.castObjectToString(extInfo.get("targetNodeId"))));
                            relation.setChildTableId(findTableId(
                                    StringBaseOpt.castObjectToString(extInfo.get("sourceNodeId"))));

                            relation.setRelationName(StringBaseOpt.castObjectToString(relInfo.get("relationName")));
                            relation.setRelationComment(StringBaseOpt.castObjectToString(relInfo.get("relationComment")));
                            List<Object> detail = relInfo.getJSONArray("referenceColumns");
                            if(detail!=null){
                                JSONObject relationDetail = new JSONObject();
                                for(Object col : detail){
                                    if(col instanceof JSONObject colMap){
                                        String parentCol = StringBaseOpt.castObjectToString(colMap.get("parentColumn"));
                                        String childCol = StringBaseOpt.castObjectToString(colMap.get("childColumn"));
                                        if(StringUtils.isNotBlank(parentCol) && StringUtils.isNotBlank(childCol)) {
                                            relationDetail.put(parentCol,childCol);
                                        }
                                    }
                                }
                                relation.setRelationDetail(relationDetail);
                            }
                            relations.add(relation);
                        }
                    }
                }
            }
        }
        return relations;
    }
}
