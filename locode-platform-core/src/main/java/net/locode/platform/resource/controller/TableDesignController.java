package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.ProjectResourceWriteManager;
import net.locode.platform.resource.service.TableDesignRemovalManager;
import net.locode.platform.resource.service.TableStructManager;
import net.locode.platform.resource.service.TranslateColumn;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Tag(name = "表结构设计接口", description = "数据库表结构设计接口")
@Controller
@RequestMapping("/res/table")
public class TableDesignController extends BaseController {

    @Autowired
    private TranslateColumn translateColumn;

    @Autowired
    private ProjectResourceWriteManager projectResourceWrites;

    @Autowired
    private TableDesignRemovalManager tableDesignRemovalManager;

    @Autowired
    private TableStructManager tableStructManager;

    @Autowired
    private ApplicationResourcesManager applicationResourcesManager;

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private net.locode.platform.resource.service.TableBatchManager tableBatchManager;

    @Operation(summary = "预览彻底删除缺失物理表的共享定义", description = "单表现场核验及其他活动设计引用检查，不执行 DDL")
    @PostMapping("/removal/preview")
    @WrapUpResponseBody
    public JSONObject previewRemoval(@RequestBody JSONObject form, HttpServletRequest request) {
        return tableDesignRemovalManager.preview(form, SessionDataUtils.assertGetSessionUser(request).getUserCode());
    }

    @Operation(summary = "彻底删除缺失物理表的共享定义", description = "提交预览 fingerprint；仅删除草稿、元数据及字段关系，不删除物理表或设计文档")
    @PostMapping("/removal")
    @WrapUpResponseBody
    public JSONObject removeDesignTable(@RequestBody JSONObject form, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        if (form == null || org.apache.commons.lang3.StringUtils.isBlank(form.getString("resourceId")))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.table_design.removal.changed"));
        var target = projectResourceWrites.resolve(Set.of(form.getString("resourceId")), List.of(), List.of(), List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), user,
                () -> tableDesignRemovalManager.remove(form, user.getUserCode()));
    }

    @Operation(summary = "预览从正式元数据完整恢复设计草稿", description = "仅预览，不执行 DDL；仅有草稿或真实表不可读的表跳过")
    @PostMapping("/revert/preview")
    @WrapUpResponseBody
    public JSONArray previewRevert(@RequestBody JSONObject form, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        return tableBatchManager.previewRevert(form.getJSONArray("targets"), user.getUserCode());
    }

    @Operation(summary = "撤销表设计变更", description = "提交预览返回的目标及 fingerprint；正文、元数据或真实结构变化后必须重新预览")
    @PostMapping("/revert")
    @WrapUpResponseBody
    public JSONArray revert(@RequestBody JSONObject form, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(revertServices(form.getJSONArray("targets")), List.of(), List.of(), List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), user, () -> {
            return tableBatchManager.revert(form.getJSONArray("targets"), user.getUserCode());

        });
    }

    @Operation(summary = "根据中文名称翻译表名或者字段名", description = "查询所有字典目录列表。")
    @RequestMapping(value = "/translate", method = RequestMethod.GET)
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole= ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public LeftRightPair<String, String> mapLabelToColumn(@RequestParam("labelName") String labelName,
                                                          String topUnit/*用于权限*/) {
        return translateColumn.translateLabel(labelName);
    }

    @Operation(summary = "获取数据库中的所有表")
    @GetMapping("/list/{databaseId}")
    @WrapUpResponseBody
    public PageQueryResult<TableStruct> listAllTables(
            @Parameter(description = "数据库ID", required = true) @PathVariable String databaseId,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        List<TableStruct> tables = tableStructManager.listDatabaseTables(databaseId, filterMap, pageDesc);
        return PageQueryResult.createResult(tables, pageDesc);
    }

    @Operation(summary = "查询单个表")
    @GetMapping("/{tableId}")
    @WrapUpResponseBody
    public TableStruct getTableStruct(
            @Parameter(description = "表结构ID", required = true) @PathVariable String tableId,
            HttpServletRequest request) {
        TableStruct tableStruct = tableStructManager.getTableStruct(tableId);
        if (tableStruct == null) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
        return tableStruct;
    }

    @Operation(summary = "删除单个表结构", description = "删除单个表结构，不会删除表")
    @DeleteMapping("/{tableId}")
    @WrapUpResponseBody
    public ResponseData deleteTableStruct(
            @Parameter(description = "表结构ID", required = true) @PathVariable String tableId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(Set.of(), List.of(tableId), List.of(), List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            TableStruct tableStruct = tableStructManager.getTableStruct(tableId);
            if (tableStruct == null) {
                return ResponseData.makeErrorMessage(604,
                        getI18nMessage("error.604.object_not_found", request, "TableStruct", tableId));
            }
            applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
            tableStructManager.deleteTableStruct(tableId);
            DataService dataService = metaDataCache.getDataService(tableStruct.getServiceId());
            OperationLogCenter.log(OperationLog.create()
                .module("tableDesign").method("delete")
                .user(currentUser.getUserCode())
                .topUnit(dataService != null ? dataService.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("删除数据表：" + tableStruct.getTableName() + "(" + tableId + ")"));
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "新建表结构数据")
    @PostMapping
    @WrapUpResponseBody
    public TableStruct saveTableStruct(
            @Parameter(description = "表结构信息", required = true) @RequestBody TableStruct tableStruct,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(Set.of(tableStruct.getServiceId()), List.of(), List.of(), List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
            tableStruct.setLastUpdator(currentUser.getUserCode());
            tableStruct.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            tableStructManager.saveTableStruct(tableStruct);
            DataService dataService = metaDataCache.getDataService(tableStruct.getServiceId());
            OperationLogCenter.log(OperationLog.create()
                .module("tableDesign").method("create")
                .user(currentUser.getUserCode())
                .topUnit(dataService != null ? dataService.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("创建数据表：" + tableStruct.getTableName()));
            return tableStruct;

        });
    }

    @Operation(summary = "根据视图SQL更新字段")
    @PostMapping("/updateViewSql")
    @WrapUpResponseBody
    public TableStruct updateViewSql(
            @Parameter(description = "表结构信息", required = true) @RequestBody TableStruct tableStruct,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
        TableStruct result = tableStructManager.updateViewSql(tableStruct);
        DataService dataService = metaDataCache.getDataService(tableStruct.getServiceId());
        OperationLogCenter.log(OperationLog.create()
            .module("tableDesign").method("update")
            .user(currentUser.getUserCode())
            .topUnit(dataService != null ? dataService.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("更新视图SQL：" + tableStruct.getTableName()));
        return result;
    }

    @Operation(summary = "修改表结构数据", description = "expectedFingerprint 必须为编辑开始时读取的 draftFingerprint；共享草稿已变化则拒绝覆盖")
    @PutMapping
    @WrapUpResponseBody
    public ResponseData updateTableStruct(
            @Parameter(description = "表结构信息及 expectedFingerprint", required = true) @RequestBody JSONObject form,
            HttpServletRequest request) {
        TableStruct tableStruct = form.toJavaObject(TableStruct.class);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(Set.of(tableStruct.getServiceId()), List.of(tableStruct.getTableId()), List.of(), List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            TableStruct existing = tableStructManager.getTableStruct(tableStruct.getTableId());
            if (existing != null) applicationResourcesManager.assertDataServicePower(existing.getServiceId(), currentUser.getUserCode());
            applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
            tableStruct.setLastUpdator(currentUser.getUserCode());
            tableStruct.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            tableStructManager.updateTableStruct(tableStruct, form.getString("expectedFingerprint"));
            DataService dataService = metaDataCache.getDataService(tableStruct.getServiceId());
            OperationLogCenter.log(OperationLog.create()
                .module("tableDesign").method("update")
                .user(currentUser.getUserCode())
                .topUnit(dataService != null ? dataService.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("修改数据表：" + tableStruct.getTableName()));
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "批量添加草稿字段", description = "tableIds 为草稿 ID；同名字段跳过，不覆盖，不发布")
    @PostMapping("/batchCreateColumns")
    @WrapUpResponseBody
    public JSONArray batchCreateColumns(@RequestBody JSONObject form, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(Set.of(), tableIds(form), List.of(), List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            return tableBatchManager.changeDraftColumns(form, currentUser.getUserCode(), false);

        });
    }

    @Operation(summary = "批量删除草稿字段", description = "tableIds + columnName；不存在的字段跳过，不修改正式元数据或数据库")
    @PutMapping("/batchDeleteColumn")
    @WrapUpResponseBody
    public JSONArray batchDeleteColumns(@RequestBody JSONObject form, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(Set.of(), tableIds(form), List.of(), List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            return tableBatchManager.changeDraftColumns(form, currentUser.getUserCode(), true);

        });
    }

    @Operation(summary = "根据创建表SQL导入字段")
    @PostMapping("/updateFromSql")
    @WrapUpResponseBody
    public TableStruct updateFromSql(
            @Parameter(description = "表结构信息", required = true) @RequestBody TableStruct tableStruct,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
        TableStruct result = tableStructManager.updateFromSql(tableStruct);
        DataService dataService = metaDataCache.getDataService(tableStruct.getServiceId());
        OperationLogCenter.log(OperationLog.create()
            .module("tableDesign").method("update")
            .user(currentUser.getUserCode())
            .topUnit(dataService != null ? dataService.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("根据SQL导入字段：" + tableStruct.getTableName()));
        return result;
    }

    @Operation(summary = "生成创建表结构的脚本", description = "生成创建表结构的脚本")
    @GetMapping("/sql/{tableId}")
    @WrapUpResponseBody
    public String createSql(
            @Parameter(description = "表结构ID", required = true) @PathVariable String tableId,
            @Parameter(description = "数据库类型") String dbtype,
            HttpServletRequest request) {
        TableStruct tableStruct = tableStructManager.getTableStruct(tableId);
        if (tableStruct == null) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
        return tableStructManager.makeCreateSql(tableId, DBType.mapDBType(dbtype, DBType.MySql));
    }

    //-----------------------------------------------------------------------------------------------------------------
    @Operation(summary = "预览发布表结构SQL", description = "生成发布表结构时将执行的SQL，不执行、不修改发布状态")
    @GetMapping("/publish/sql/{tableId}")
    @WrapUpResponseBody
    public JSONObject previewPublishSql(
            @Parameter(description = "表结构ID", required = true) @PathVariable String tableId,
            HttpServletRequest request) {
        TableStruct tableStruct = tableStructManager.getTableStruct(tableId);
        if (tableStruct == null) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
        return tableStructManager.previewPublish(tableId);
    }

    @Operation(summary = "查询需核对的表结构发布尝试", description = "独立于DDL预览，元数据漂移时仍可读取发布回执")
    @GetMapping("/publish/attempts/{tableId}")
    @WrapUpResponseBody
    public JSONArray listPublishAttempts(@PathVariable String tableId, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        TableStruct draft = tableStructManager.getTableStruct(tableId);
        if (draft == null) return new JSONArray();
        applicationResourcesManager.assertDataServicePower(draft.getServiceId(), user.getUserCode());
        return tableStructManager.listPublishAttempts(tableId);
    }

    @Operation(summary = "核对表结构发布结果", description = "只读真实表并记录核对回执，不执行DDL；之后须重新预览并人工发布")
    @PostMapping("/publish/{tableId}/attempts/{attemptId}/reconciliation")
    @WrapUpResponseBody
    public JSONObject reconcilePublishAttempt(@PathVariable String tableId, @PathVariable String attemptId,
            @RequestBody JSONObject command, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        TableStruct draft = tableStructManager.getTableStruct(tableId);
        if (draft == null) throw new com.centit.support.common.ObjectException(com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                getI18nMessage("error.metadata.target_missing", request));
        applicationResourcesManager.assertDataServicePower(draft.getServiceId(), user.getUserCode());
        if (!command.keySet().equals(Set.of("receiptFingerprint")) || !(command.get("receiptFingerprint") instanceof String))
            throw new com.centit.support.common.ObjectException(com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                    getI18nMessage("error.metadata.review_required", request));
        return tableStructManager.reconcilePublishAttempt(tableId, attemptId, command.getString("receiptFingerprint"),
                ProjectWriteTargetResolver.expectedGenerations(request), user);
    }

    @Operation(summary = "发布表结构")
    @PostMapping("/publish/{tableId}")
    @WrapUpResponseBody
    public ResponseData publishSingleTable(
            @Parameter(description = "表结构ID", required = true) @PathVariable String tableId,
            @RequestBody JSONObject preview,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        TableStruct tableStruct = tableStructManager.getTableStruct(tableId);
        if (tableStruct == null) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request, "TableStruct", tableId));
        }
        applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
        DataService dataService = metaDataCache.getDataService(tableStruct.getServiceId());
        OperationLogCenter.log(OperationLog.create()
            .module("tableDesign").method("publish")
            .user(currentUser.getUserCode())
            .topUnit(dataService != null ? dataService.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("发布表结构：" + tableStruct.getTableName() + "(" + tableId + ")"));
        return tableStructManager.publishReviewed(tableId, preview.getString("fingerprint"), ProjectWriteTargetResolver.expectedGenerations(request), currentUser);
    }

    @Operation(summary = "发布数据库表结构", description = "仅发布 targets 明确列出的已预览表结构；每项须携带草稿 ID 和预览 fingerprint")
    @PostMapping("/publishDatabase/{databaseId}")
    @WrapUpResponseBody
    public ResponseData publishDatabaseTables(
            @Parameter(description = "数据库ID", required = true) @PathVariable String databaseId,
            @RequestBody JSONObject body, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
        DataService dataService = metaDataCache.getDataService(databaseId);
        OperationLogCenter.log(OperationLog.create()
            .module("tableDesign").method("publish")
            .user(currentUser.getUserCode())
            .topUnit(dataService != null ? dataService.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("发布数据库表结构：" + databaseId));
        return tableStructManager.publishDatabaseTables(databaseId, body.getJSONArray("targets"), ProjectWriteTargetResolver.expectedGenerations(request), currentUser);
    }
    private static List<String> tableIds(JSONObject form) {
        JSONArray values = form.getJSONArray("tableIds");
        if (values == null || values.isEmpty()) throw new com.centit.support.common.ObjectException(
                com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                net.locode.platform.framework.common.I18nSupport.getMessage("error.metadata.targets_required"));
        List<String> result = new ArrayList<>();
        for (Object value : values) {
            if (!(value instanceof String id) || id.isBlank()) throw new com.centit.support.common.ObjectException(
                    com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                    net.locode.platform.framework.common.I18nSupport.getMessage("error.metadata.targets_required"));
            result.add(id);
        }
        return result;
    }

    private static Set<String> revertServices(JSONArray targets) {
        Set<String> result = new java.util.TreeSet<>();
        if (targets != null) for (Object value : targets) {
            if (!(value instanceof JSONObject object) || object.getString("resourceId") == null) throw new com.centit.support.common.ObjectException(
                    com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                    net.locode.platform.framework.common.I18nSupport.getMessage("error.metadata.targets_required"));
            result.add(object.getString("resourceId"));
        }
        return result;
    }

}
