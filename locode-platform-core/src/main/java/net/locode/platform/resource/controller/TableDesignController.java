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
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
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
import net.locode.platform.resource.service.TableStructManager;
import net.locode.platform.resource.service.TranslateColumn;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Tag(name = "表结构设计接口", description = "数据库表结构设计接口")
@Controller
@RequestMapping("/res/table")
public class TableDesignController extends BaseController {

    @Autowired
    private TranslateColumn translateColumn;

    @Autowired
    private ModuleManager moduleManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private TableStructManager tableStructManager;

    @Autowired
    private ApplicationResourcesManager applicationResourcesManager;

    @Autowired
    private MetaDataCache metaDataCache;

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
        TableStruct tableStruct = tableStructManager.getTableStruct(tableId);
        if (tableStruct == null) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request, "TableStruct", tableId));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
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
    }

    @Operation(summary = "新建表结构数据")
    @PostMapping
    @WrapUpResponseBody
    public TableStruct saveTableStruct(
            @Parameter(description = "表结构信息", required = true) @RequestBody TableStruct tableStruct,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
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

    @Operation(summary = "修改表结构数据")
    @PutMapping
    @WrapUpResponseBody
    public ResponseData updateTableStruct(
            @Parameter(description = "表结构信息", required = true) @RequestBody TableStruct tableStruct,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
        tableStruct.setLastUpdator(currentUser.getUserCode());
        tableStruct.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        tableStructManager.updateTableStruct(tableStruct);
        DataService dataService = metaDataCache.getDataService(tableStruct.getServiceId());
        OperationLogCenter.log(OperationLog.create()
            .module("tableDesign").method("update")
            .user(currentUser.getUserCode())
            .topUnit(dataService != null ? dataService.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("修改数据表：" + tableStruct.getTableName()));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "批量创建或更新字段", description = "在多个表中批量添加或覆盖字段，字段信息在metadataJson中")
    @PostMapping("/batchCreateColumns")
    @WrapUpResponseBody
    public ResponseData batchCreateColumns(
            @Parameter(description = "批量操作参数，包含tableIds和字段信息", required = true) @RequestBody JSONObject formJson,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        JSONArray tableIds = formJson.getJSONArray("tableIds");
        if (tableIds == null || tableIds.isEmpty()) {
            return ResponseData.makeErrorMessage(611, I18nSupport.getMessage("error.611.table_id_required"));
        }

        JSONObject columns = formJson.getJSONObject("columns");
        if (columns == null || !columns.containsKey("columns")) {
            return ResponseData.makeErrorMessage(611, I18nSupport.getMessage("error.611.columns_required"));
        }

        int successCount = 0;
        for (Object tableIdObj : tableIds) {
            String tableId = tableIdObj.toString();
            TableStruct existingStruct = tableStructManager.getTableStruct(tableId);
            if (existingStruct == null) {
                continue;
            }
            applicationResourcesManager.assertDataServicePower(existingStruct.getServiceId(), currentUser.getUserCode());
            TableStruct newStruct = new TableStruct();
            newStruct.setMetadataJson(columns);
            tableStructManager.batchCreateColumns(existingStruct, newStruct);
            existingStruct.setLastUpdator(currentUser.getUserCode());
            existingStruct.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            tableStructManager.updateTableStruct(existingStruct);
            DataService dataService = metaDataCache.getDataService(existingStruct.getServiceId());
            OperationLogCenter.log(OperationLog.create()
                .module("tableDesign").method("batchCreateColumns")
                .user(currentUser.getUserCode())
                .topUnit(dataService != null ? dataService.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("批量创建或更新字段：" + existingStruct.getTableName()));

            successCount++;
        }

        return ResponseData.makeSuccessResponse("成功处理 " + successCount + " 个表");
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
    public List<String> previewPublishSql(
            @Parameter(description = "表结构ID", required = true) @PathVariable String tableId,
            HttpServletRequest request) {
        TableStruct tableStruct = tableStructManager.getTableStruct(tableId);
        if (tableStruct == null) {
            return List.of();
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(tableStruct.getServiceId(), currentUser.getUserCode());
        return tableStructManager.makePublishSqlList(tableId);
    }

    @Operation(summary = "发布表结构")
    @PostMapping("/publish/{tableId}")
    @WrapUpResponseBody
    public ResponseData publishSingleTable(
            @Parameter(description = "表结构ID", required = true) @PathVariable String tableId,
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
        return tableStructManager.publishTable(tableStruct, currentUser);
    }

    @Operation(summary = "发布模块表结构", description = "发布模块下所有表结构")
    @PostMapping("/publishModule/{moduleId}")
    @WrapUpResponseBody
    public ResponseData publishModuleTables(
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ModuleInfo moduleInfo = moduleManager.getModuleById(moduleId);
        if (moduleInfo == null) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request, "ModuleInfo", moduleId));
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), moduleInfo.getApplicationId(), currentUser.getUserCode());
        OperationLogCenter.log(OperationLog.create()
            .module("tableDesign").method("publish")
            .user(currentUser.getUserCode())
            .topUnit(applicationInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("发布模块表结构：" + moduleInfo.getModuleName()));
        return tableStructManager.publishModuleTables(moduleInfo, currentUser);
    }

    @Operation(summary = "发布数据库表结构", description = "发布数据库下所有待发布表结构")
    @PostMapping("/publishDatabase/{databaseId}")
    @WrapUpResponseBody
    public ResponseData publishDatabaseTables(
            @Parameter(description = "数据库ID", required = true) @PathVariable String databaseId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
        DataService dataService = metaDataCache.getDataService(databaseId);
        OperationLogCenter.log(OperationLog.create()
            .module("tableDesign").method("publish")
            .user(currentUser.getUserCode())
            .topUnit(dataService != null ? dataService.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("发布数据库表结构：" + databaseId));
        return tableStructManager.publishDatabaseTables(databaseId, currentUser);
    }
}
