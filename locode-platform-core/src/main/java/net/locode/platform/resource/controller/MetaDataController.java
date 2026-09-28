package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.*;
import com.centit.support.common.ObjectException;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.utils.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.common.I18nSupport;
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
                    "返回同步后的 physical、metadata、draft 数据和对应表ID。")
    @PostMapping("/syncTables")
    @WrapUpResponseBody
    public JSONObject syncTablesMateData(@RequestBody JSONObject tablesDesc, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String databaseId = tablesDesc.getString("databaseId");
        String[] tableNames = StringBaseOpt.objectToStringArray(tablesDesc.get("tableNames"));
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
    }

    @Operation(summary = "反向工程接口，反向工程数据库中所有的表")
    @PostMapping("/syncDatabase/{databaseId}")
    @WrapUpResponseBody
    public void syncDatabaseMateData(
            @Parameter(description = "数据库ID", required = true) @PathVariable String databaseId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
        metaDataManager.syncDb(databaseId, currentUser.getUserCode(), null);
        DataService dataService = metaDataCache.getDataService(databaseId);
        OperationLogCenter.log(OperationLog.create()
            .module("metadata").method("syncDatabase")
            .user(currentUser.getUserCode())
            .topUnit(dataService != null ? dataService.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("反向工程同步数据库：" + databaseId));
    }

    @Operation(summary = "获取数据库中指定表的元数据（含字段）")
    @GetMapping("/database/{databaseId}/{tableName}")
    @WrapUpResponseBody
    public SimpleTableInfo getDatabaseTableMetadata(
            @Parameter(description = "数据库ID", required = true) @PathVariable String databaseId,
            @Parameter(description = "表名", required = true) @PathVariable String tableName,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.assertDataServicePower(databaseId, currentUser.getUserCode());
        return metaDataManager.getRealTableWithColumns(databaseId, tableName);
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
        assertTablePower(metaRelation.getParentTableId(), currentUser);
        metaDataManager.createRelation(metaRelation);
        OperationLogCenter.log(OperationLog.create()
            .module("metadata").method("create")
            .user(currentUser.getUserCode())
            .topUnit(getTopUnitByTableId(metaRelation.getParentTableId()))
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("创建关联关系"));
        return metaRelation;
    }

    @Operation(summary = "更新关联关系元数据, 更新子表")
    @PutMapping("/relation")
    @WrapUpResponseBody
    public void updateTableRelation(
            @RequestBody MetaRelation metaRelation,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        assertTablePower(metaRelation.getParentTableId(), currentUser);
        metaDataManager.updateRelation(metaRelation);
        OperationLogCenter.log(OperationLog.create()
            .module("metadata").method("update")
            .user(currentUser.getUserCode())
            .topUnit(getTopUnitByTableId(metaRelation.getParentTableId()))
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("更新关联关系"));
    }

    @Operation(summary = "删除关联关系元数据, 删除子表")
    @DeleteMapping("/relation/{relationId}")
    @WrapUpResponseBody
    public void deleteTableRelation(
            @Parameter(description = "关联关系ID", required = true) @PathVariable String relationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        MetaRelation metaRelation = metaDataManager.getMetaRelationById(relationId);
        assertTablePower(metaRelation.getParentTableId(), currentUser);
        metaDataManager.deleteRelation(relationId);
        OperationLogCenter.log(OperationLog.create()
            .module("metadata").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(getTopUnitByTableId(metaRelation.getParentTableId()))
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除关联关系：" + relationId));
    }

    @Operation(summary = "批量修改表的属性", description = "可修改：fulltextSearch、writeOptLog、deleteTagField、checkVersionField")
    @PutMapping("/batchUpdateTable")
    @WrapUpResponseBody
    public void batchUpdateTableProps(@RequestBody JSONObject formJson, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        JSONObject filter = formJson.getJSONObject("filter");
        if (filter == null) {
            return;
        }

        JSONObject props = formJson.getJSONObject("props");
        if (props == null || props.isEmpty()) {
            return;
        }

        List<MetaTable> tables = metaDataManager.searchMateTable(filter);
        if (tables == null || tables.isEmpty()) {
            return;
        }
        assertTableListPower(tables, currentUser);

        MetaTable tableInfo = new MetaTable();
        Object fulltextSearch = props.get("fulltextSearch");
        if (fulltextSearch != null) {
            tableInfo.setFulltextSearch(BooleanBaseOpt.castObjectToBoolean(fulltextSearch, false) ? "T" : "F");
        }

        Object writeOptLog = props.get("writeOptLog");
        if (writeOptLog != null) {
            tableInfo.setWriteOptLog(BooleanBaseOpt.castObjectToBoolean(writeOptLog, false) ? "T" : "F");
        }

        tableInfo.setDeleteTagField(StringRegularOpt.trimStringBlankAsNull(props.getString("deleteTagField")));
        tableInfo.setCheckVersionField(StringRegularOpt.trimStringBlankAsNull(props.getString("checkVersionField")));

        for (MetaTable metaTable : tables) {
            tableInfo.setTableId(metaTable.getTableId());
            metaDataManager.updateMetaTable(tableInfo);
        }
    }

    @Operation(summary = "批量修改表的字段属性", description = "可修改：生成规则、脱敏、校验、延时加载、必填等")
    @PutMapping("/batchUpdateColumn")
    @WrapUpResponseBody
    public int batchUpdateTableColumns(@RequestBody JSONObject formJson, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        JSONObject filter = formJson.getJSONObject("filter");
        if (filter == null) {
            return 0;
        }

        JSONObject props = formJson.getJSONObject("props");
        if (props == null || props.isEmpty()) {
            return 0;
        }
        String columnName = props.getString("columnName");
        if (StringUtils.isBlank(columnName)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.column_name_required"));
        }

        List<MetaTable> tables = metaDataManager.searchMateTable(filter);
        if (tables == null || tables.isEmpty()) {
            return 0;
        }
        assertTableListPower(tables, currentUser);
        MetaColumn columnInfo = new MetaColumn();

        columnInfo.setColumnName(columnName);
        Object mandatory = props.get("mandatory");
        if (mandatory != null) {
            columnInfo.setMandatory(BooleanBaseOpt.castObjectToBoolean(mandatory, null));
        }
        Object lazyFetch = props.get("lazyFetch");
        if (lazyFetch != null) {
            columnInfo.setLazyFetch(BooleanBaseOpt.castObjectToBoolean(lazyFetch, null));
        }
        columnInfo.setReferenceType(StringRegularOpt.trimStringBlankAsNull(props.getString("referenceType")));
        columnInfo.setReferenceData(StringRegularOpt.trimStringBlankAsNull(props.getString("referenceData")));
        columnInfo.setCheckRuleId(StringRegularOpt.trimStringBlankAsNull(props.getString("checkRuleId")));
        JSONObject checkRuleParams = props.getJSONObject("checkRuleParams");
        if (checkRuleParams != null) {
            columnInfo.setCheckRuleParams(checkRuleParams);
        }

        columnInfo.setAutoCreateCondition(StringRegularOpt.trimStringBlankAsNull(props.getString("autoCreateCondition")));
        columnInfo.setAutoCreateRule(StringRegularOpt.trimStringBlankAsNull(props.getString("autoCreateRule")));
        columnInfo.setAutoCreateParam(StringRegularOpt.trimStringBlankAsNull(props.getString("autoCreateParam")));
        columnInfo.setSensitiveType(StringRegularOpt.trimStringBlankAsNull(props.getString("sensitiveType")));
        int updated = 0;
        for (MetaTable metaTable : tables) {
            MetaColumn column = metaDataManager.getMetaColumn(metaTable.getTableId(), columnName);
            if (column != null) {
                columnInfo.setTableId(metaTable.getTableId());
                metaDataManager.updateMetaColumn(columnInfo);
                updated++;
            }
        }
        return updated;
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
