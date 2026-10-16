package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.utils.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.service.ProjectResourceWriteManager;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Tag(name = "数据可元数据管理")
@Controller
@RequestMapping("/res/meta")
public class MetaDataController extends BaseController {
    @Autowired private ProjectResourceWriteManager projectResourceWrites;

    @Autowired
    private ApplicationResourcesManager applicationResourcesManager;

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private MetaDataManager metaDataManager;

    @Operation(summary = "数据库中表分页查询")
    @GetMapping("/tables/{databaseId}")
    @WrapUpResponseBody
    public PageQueryResult<Object> metaTables(
            @Parameter(description = "数据库资源ID", required = true) @PathVariable String databaseId,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("serviceId", databaseId);
        JSONArray list = metaDataManager.listMetaTables(searchColumn, pageDesc);
        return PageQueryResult.createJSONArrayResult(list, pageDesc);
    }

    @Operation(summary = "查询单个表元数据")
    @GetMapping("/table/{tableId}")
    @WrapUpResponseBody
    public MetaTable getMetaTable(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        assertTablePower(tableId, currentUser);
        return metaDataManager.getMetaTableWithReferences(tableId);
    }

    @Operation(summary = "查询列元数据")
    @GetMapping("/columns/{tableId}")
    @WrapUpResponseBody
    public PageQueryResult<MetaColumn> listColumns(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        assertTablePower(tableId, currentUser);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("tableId", tableId);
        List<MetaColumn> list = metaDataManager.listMetaColumns(searchColumn, pageDesc);
        return PageQueryResult.createResult(list, pageDesc);
    }

    @Operation(summary = "查询单个字段的关联数据", description = "REFERENCE_TYPE != '0'有效")
    @GetMapping("/reference/{tableId}/{columnName}")
    @WrapUpResponseBody
    public Map<String, String> getColumnReferenceData(
            @Parameter(description = "表元数据ID", required = true) @PathVariable String tableId,
            @Parameter(description = "列名", required = true) @PathVariable String columnName,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        assertTablePower(tableId, currentUser);
        MetaColumn col = metaDataManager.getMetaColumn(tableId, columnName);
        if (col == null || StringUtils.isBlank(col.getReferenceType())
                || "0".equals(col.getReferenceType())) {
            return null;
        }
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        DataService dataService = metaDataCache.getDataService(tableInfo.getServiceId());
        String topUnit = dataService.getTopUnit();
        String lang = WebOptUtils.getCurrentLang(request);
        return switch (col.getReferenceType()) {
            case "1" -> CodeRepositoryUtil.getLabelValueMap(
                topUnit, col.getReferenceData(), lang, true);
            case "2" -> CollectionsOpt.objectMapToStringMap(CollectionsOpt.objectToMap(
                JSON.parse(col.getReferenceData())));
            case "3" -> {
                Map<String, Object> searchColumn = collectRequestParameters(request);
                try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService)) {
                    QueryAndNamedParams qAp = ParamsDrivenSQL.translateQuery(col.getReferenceData(), searchColumn);
                    List<Object[]> objects = DatabaseAccess.findObjectsBySql(
                        conn, qAp.getQuery(), qAp.getParams());
                    // 只读短连接：显式结束事务，避免连接带未提交事务归还池后被下一个借用者继承。
                    conn.commit();
                    if (objects != null) {
                        Map<String, String> stringMap = new HashMap<>(objects.size() * 3 / 2 + 1);
                        for (Object[] objs : objects) {
                            if (objs != null && objs.length >= 2) {
                                stringMap.put(StringBaseOpt.objectToString(objs[0]),
                                    StringBaseOpt.objectToString(objs[1]));
                            }
                        }
                        yield stringMap;
                    }
                } catch (SQLException | IOException e) {
                    throw new ObjectException(col, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
                }
                yield null;
            }
            case "Y" -> {
                Map<String, String> stringMap = new HashMap<>(120);
                for (int i = 1; i < 100; i++) {
                    stringMap.put(String.valueOf(1950 + i), String.valueOf(1950 + i));
                }
                yield stringMap;
            }
            case "M" -> {
                Map<String, String> stringMap = new HashMap<>(100);
                for (int i = 1; i < 13; i++) {
                    stringMap.put(String.valueOf(i), String.valueOf(i));
                }
                yield stringMap;
            }
            default -> null;
        };
    }

    @Operation(summary = "获取数据库原表列表（不含字段）")
    @GetMapping("/database/{databaseId}")
    @WrapUpResponseBody
    public List<SimpleTableInfo> listDatabaseTablesMetadata(
            @Parameter(description = "数据库ID", required = true) @PathVariable String databaseId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
        return metaDataManager.listRealTablesWithoutColumn(databaseId);
    }

    @Operation(summary = "反向工程接口，对指定的表进行数据库结构同步，以数据库中的表结构为准",
            description = "请求体 tablesDesc 包含以下字段：\n" +
                    "- databaseId (String): 数据库资源ID，必填\n" +
                    "- tableNames (String[]): 要同步的表名数组，必填\n" +
                    "只更新正式元数据；保留草稿正文，仅依据真实结构重新计算发布状态。返回两类 ID。")
    @PostMapping("/syncTables")
    @WrapUpResponseBody
    public JSONObject syncTablesMateData(@RequestBody JSONObject tablesDesc, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String databaseId = tablesDesc.getString("databaseId");
        String[] tableNames = StringBaseOpt.objectToStringArray(tablesDesc.get("tableNames"));
        var target = projectResourceWrites.resolve(java.util.Set.of(databaseId), java.util.List.of(), java.util.List.of(), java.util.List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {

            if(tableNames == null || tableNames.length == 0){
                JSONObject result = new JSONObject();
                result.put("databaseId", databaseId);
                result.put("tables", new JSONArray());
                return result;
            }
            applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
            JSONArray tables = metaDataManager.syncDb(databaseId, currentUser.getUserCode(), tableNames);
            DataService dataService = metaDataCache.getDataService(databaseId);
            OperationLogCenter.log(OperationLog.create()
                .module("metadata").method("syncTables")
                .user(currentUser.getUserCode())
                .topUnit(dataService != null ? dataService.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("同步数据库表结构"));
            JSONObject result = new JSONObject();
            result.put("databaseId", databaseId);
            result.put("tables", tables);
            return result;

        });
    }

    @Operation(summary = "反向工程接口，反向工程数据库中所有的表")
    @PostMapping("/syncDatabase/{databaseId}")
    @WrapUpResponseBody
    public JSONObject syncDatabaseMateData(
            @Parameter(description = "数据库ID", required = true) @PathVariable String databaseId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(java.util.Set.of(databaseId), java.util.List.of(), java.util.List.of(), java.util.List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
            JSONArray tables = metaDataManager.syncDb(databaseId, currentUser.getUserCode(), null);
            DataService dataService = metaDataCache.getDataService(databaseId);
            OperationLogCenter.log(OperationLog.create()
                .module("metadata").method("syncDatabase")
                .user(currentUser.getUserCode())
                .topUnit(dataService != null ? dataService.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("反向工程同步数据库：" + databaseId));
            return JSONObject.of("databaseId", databaseId, "tables", tables);

        });
    }

    @Operation(summary = "获取数据库中指定表的元数据（含字段、支持的索引及视图定义）")
    @GetMapping("/database/{databaseId}/{tableName}")
    @WrapUpResponseBody
    public JSONObject getDatabaseTableMetadata(
            @Parameter(description = "数据库ID", required = true) @PathVariable String databaseId,
            @Parameter(description = "表名", required = true) @PathVariable String tableName,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
        return metaDataManager.getRealTableDetails(databaseId, tableName);
    }

    @Operation(summary = "只读核验物理表字段、主键、索引和外键，读取失败不返回部分结构")
    @GetMapping("/database/{databaseId}/{tableName}/verification")
    @WrapUpResponseBody
    public JSONObject verifyDatabaseTable(
            @Parameter(description = "数据库ID", required = true) @PathVariable String databaseId,
            @Parameter(description = "实际表名", required = true) @PathVariable String tableName,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
        return metaDataManager.verifyRealTable(databaseId, tableName);
    }

    @Operation(summary = "查询表的SQL向导元数据")
    @GetMapping("/sqlWizard/{tableId}/{aliasName}")
    @WrapUpResponseBody
    public JSONObject sqlWizardMateData(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "表别名", required = true) @PathVariable String aliasName,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        assertTablePower(tableId, currentUser);
        MetaTable tableInfo = metaDataCache.getTableInfoWithRelations(tableId);
        DataService dataService = metaDataManager.getDatabaseInfo(tableInfo.getServiceId());
        JSONObject json = new JSONObject();
        json.put("databaseType", DBType.mapDBType(dataService.getDatabaseUrl()).name());
        JSONArray tableList = new JSONArray();
        JSONObject tableJson = new JSONObject();
        tableJson.put("table", tableInfo.getTableName());
        tableJson.put("tableAlias", aliasName);
        tableJson.put("title", tableInfo.getTableLabelName());
        tableJson.put("tableId", tableInfo.getTableId());
        tableList.add(tableJson);
        List<MetaRelation> relations = tableInfo.getRelations();
        if (relations != null) {
            int ind = 0;
            for (MetaRelation relation : relations) {
                tableJson = new JSONObject();
                MetaTable childTableInfo = metaDataCache.getTableInfo(relation.getChildTableId());
                tableJson.put("table", childTableInfo.getTableName());
                tableJson.put("tableAlias", aliasName + "_" + ind);
                tableJson.put("title", childTableInfo.getTableLabelName());
                tableJson.put("tableId", relation.getChildTableId());

                JSONArray joinColumns = new JSONArray();
                JSONObject relationDetail = relation.getRelationDetail();
                if (relationDetail != null) {
                    for (Map.Entry<String, Object> entry : relationDetail.entrySet()) {
                        JSONObject relJson = new JSONObject();
                        relJson.put("leftColumn", entry.getKey());
                        relJson.put("rightColumn", StringBaseOpt.castObjectToString(entry.getValue()));
                        joinColumns.add(relJson);
                    }
                }
                tableJson.put("joinColumns", joinColumns);
                tableList.add(tableJson);
                ind++;
            }
        }
        json.put("tableList", tableList);

        JSONArray tableFields = new JSONArray();
        for (MetaColumn column : tableInfo.getColumns()) {
            JSONObject colJson = new JSONObject();
            colJson.put("column", column.getColumnName());
            colJson.put("tableAlias", aliasName);
            colJson.put("title", column.getFieldLabelName());
            tableFields.add(colJson);
        }
        json.put("tableFields", tableFields);
        return json;
    }

    @Operation(summary = "修改表元数据")
    @PutMapping("/table/{tableId}")
    @WrapUpResponseBody
    public void updateMetaTable(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @RequestBody MetaTable metaTable,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(metaTable.getServiceId() == null ? java.util.Set.of() : java.util.Set.of(metaTable.getServiceId()), java.util.List.of(), java.util.List.of(tableId), java.util.List.of());
        projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            assertTablePower(tableId, currentUser);
            metaTable.setTableId(tableId);
            metaTable.setLastUpdator(currentUser.getUserCode());
            metaTable.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            metaDataManager.updateMetaTable(metaTable);
            OperationLogCenter.log(OperationLog.create()
                .module("metadata").method("update")
                .user(currentUser.getUserCode())
                .topUnit(getTopUnitByTableId(tableId))
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("修改表元数据：" + tableId));

            return null;
        });
    }

    @Operation(summary = "修改列元数据")
    @PutMapping("/column/{tableId}/{columnCode}")
    @WrapUpResponseBody
    public void updateMetaColumns(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "字段名", required = true) @PathVariable String columnCode,
            @RequestBody MetaColumn metaColumn,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(java.util.Set.of(), java.util.List.of(), java.util.List.of(tableId), java.util.List.of());
        projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            assertTablePower(tableId, currentUser);
            metaColumn.setTableId(tableId);
            metaColumn.setColumnName(columnCode);
            metaColumn.setLastUpdator(currentUser.getUserCode());
            metaColumn.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            if ("0".equals(metaColumn.getReferenceType())) {
                metaColumn.setReferenceData(null);
            }
            if ("N".equalsIgnoreCase(metaColumn.getAutoCreateRule())) {
                metaColumn.setAutoCreateParam(null);
            }
            metaDataManager.updateMetaColumnWithNullField(metaColumn);
            OperationLogCenter.log(OperationLog.create()
                .module("metadata").method("update")
                .user(currentUser.getUserCode())
                .topUnit(getTopUnitByTableId(tableId))
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("修改列元数据：" + tableId + "." + columnCode));

            return null;
        });
    }

    @Operation(summary = "查询关联关系元数据")
    @GetMapping("/relations/{tableId}")
    @WrapUpResponseBody
    public PageQueryResult<MetaRelation> metaRelation(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        assertTablePower(tableId, currentUser);
        List<MetaRelation> list = metaDataManager.listMetaRelation(tableId, pageDesc);
        return PageQueryResult.createResult(list, pageDesc);
    }

    @Operation(summary = "新建关联关系元数据")
    @PostMapping("/relation")
    @WrapUpResponseBody
    public MetaRelation createTableRelation(
            @RequestBody MetaRelation metaRelation,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(java.util.Set.of(), java.util.List.of(), java.util.List.of(metaRelation.getParentTableId(), metaRelation.getChildTableId()), java.util.List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            assertTablePower(metaRelation.getParentTableId(), currentUser);
            metaDataManager.createRelation(metaRelation);
            OperationLogCenter.log(OperationLog.create()
                .module("metadata").method("create")
                .user(currentUser.getUserCode())
                .topUnit(getTopUnitByTableId(metaRelation.getParentTableId()))
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("创建关联关系"));
            return metaRelation;

        });
    }

    @Operation(summary = "更新关联关系元数据, 更新子表")
    @PutMapping("/relation")
    @WrapUpResponseBody
    public void updateTableRelation(
            @RequestBody MetaRelation metaRelation,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(java.util.Set.of(), java.util.List.of(), java.util.List.of(metaRelation.getParentTableId(), metaRelation.getChildTableId()), java.util.List.of(metaRelation.getRelationId()));
        projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            assertTablePower(metaRelation.getParentTableId(), currentUser);
            metaDataManager.updateRelation(metaRelation);
            OperationLogCenter.log(OperationLog.create()
                .module("metadata").method("update")
                .user(currentUser.getUserCode())
                .topUnit(getTopUnitByTableId(metaRelation.getParentTableId()))
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("更新关联关系"));

            return null;
        });
    }

    @Operation(summary = "删除关联关系元数据, 删除子表")
    @DeleteMapping("/relation/{relationId}")
    @WrapUpResponseBody
    public void deleteTableRelation(
            @Parameter(description = "关联关系ID", required = true) @PathVariable String relationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(java.util.Set.of(), java.util.List.of(), java.util.List.of(), java.util.List.of(relationId));
        projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            MetaRelation metaRelation = metaDataManager.getMetaRelationById(relationId);
            assertTablePower(metaRelation.getParentTableId(), currentUser);
            metaDataManager.deleteRelation(relationId);
            OperationLogCenter.log(OperationLog.create()
                .module("metadata").method("delete")
                .user(currentUser.getUserCode())
                .topUnit(getTopUnitByTableId(metaRelation.getParentTableId()))
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("删除关联关系：" + relationId));

            return null;
        });
    }

    @Operation(summary = "按明确元数据 ID 批量修改表属性", description = "tableIds + props；未提交字段不修改，显式 null 清空")
    @PutMapping("/batchUpdateTable")
    @WrapUpResponseBody
    public JSONArray batchUpdateTableProps(@RequestBody JSONObject form, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(java.util.Set.of(), java.util.List.of(), form.getList("tableIds", String.class), java.util.List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            return metaDataManager.patchMetadata(form, currentUser.getUserCode(), false);

        });
    }

    @Operation(summary = "按明确元数据 ID 批量修改同名字段属性")
    @PutMapping("/batchUpdateColumn")
    @WrapUpResponseBody
    public JSONArray batchUpdateTableColumns(@RequestBody JSONObject form, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectResourceWrites.resolve(java.util.Set.of(), java.util.List.of(), form.getList("tableIds", String.class), java.util.List.of());
        return projectResourceWrites.execute(target, ProjectWriteTargetResolver.expectedGenerations(request), currentUser, () -> {
            return metaDataManager.patchMetadata(form, currentUser.getUserCode(), true);

        });
    }

    private String getTopUnitByTableId(String tableId) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        if (tableInfo == null) {
            return null;
        }
        DataService dataService = metaDataCache.getDataService(tableInfo.getServiceId());
        return dataService != null ? dataService.getTopUnit() : null;
    }

    private void assertTablePower(String tableId, UserInfo currentUser) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        applicationResourcesManager.assertDataServicePower(
            tableInfo.getServiceId(), currentUser.getUserCode());
    }

    private void assertTableListPower(List<MetaTable> tables, UserInfo currentUser) {
        if (tables == null || tables.isEmpty()) {
            return;
        }
        for (MetaTable table : tables) {
            if (table != null && StringUtils.isNotBlank(table.getServiceId())) {
                applicationResourcesManager.assertDataServicePower(
                    table.getServiceId(), currentUser.getUserCode());
            }
        }
    }
}
