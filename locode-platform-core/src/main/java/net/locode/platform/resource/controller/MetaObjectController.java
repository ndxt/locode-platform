package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.ResourceInfo;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaObjectService;
import net.locode.platform.resource.transaction.MetadataJdbcTransaction;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Tag(name = "表中的数据管理", description = "数据库表表中的数据管理")
@Controller
@RequestMapping("/res/data")
public class MetaObjectController extends BaseController {

    @Autowired
    private MetaObjectService metaObjectService;

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private ApplicationResourcesManager applicationResourcesManager;

    @Operation(summary = "分页查询数据库表数据列表")
    @GetMapping("/{tableId}/list")
    @WrapUpResponseBody
    @MetadataJdbcTransaction
    public PageQueryResult<Object> listObjects(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            @Parameter(description = "返回字段") String[] fields,
            HttpServletRequest request) {
        checkUserOptPower(request, tableId);
        Map<String, Object> params = collectRequestParameters(request);
        JSONArray ja = metaObjectService.pageQueryObjects(tableId, params, pageDesc);
        return PageQueryResult.createJSONArrayResult(ja, pageDesc, fields);
    }

    @Operation(summary = "获取一个数据", description = "主键作为参数以key-value形式提交")
    @GetMapping("/{tableId}")
    @WrapUpResponseBody
    @MetadataJdbcTransaction
    public Map<String, Object> getObject(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            HttpServletRequest request) {
        checkUserOptPower(request, tableId);
        Map<String, Object> parameters = collectRequestParameters(request);
        return metaObjectService.getObjectById(tableId, parameters);
    }

    @Operation(summary = "修改数据库表数据")
    @PutMapping("/{tableId}")
    @WrapUpResponseBody
    @MetadataJdbcTransaction
    public ResponseData updateObject(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "数据内容", required = true) @RequestBody JSONObject jsonObject,
            HttpServletRequest request) {
        checkUserOptPower(request, tableId);
        metaObjectService.updateObject(tableId, jsonObject);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "根据属性修改数据库表数据")
    @PutMapping("/{tableId}/batch")
    @WrapUpResponseBody
    @MetadataJdbcTransaction
    public ResponseData batchUpdateObject(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "更新字段", required = true) @RequestBody JSONObject fieldValues,
            HttpServletRequest request) {
        checkUserOptPower(request, tableId);
        Map<String, Object> params = collectRequestParameters(request);
        int count = metaObjectService.updateObjectsByProperties(tableId, fieldValues, params);
        if (count == 0) {
            return ResponseData.makeErrorMessage("无对应sql生成");
        }
        return ResponseData.makeSuccessResponse("成功更新" + count + "条");
    }

    @Operation(summary = "批量删除数据库表数据")
    @PutMapping("/{tableId}/batchDelete")
    @WrapUpResponseBody
    @MetadataJdbcTransaction
    public ResponseData batchDeleteObject(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "主键集合", required = true) @RequestBody JSONArray primaryArray,
            @Parameter(description = "子表层次") Integer withChildrenDeep,
            HttpServletRequest request) {
        checkUserOptPower(request, tableId);
        if (primaryArray == null || primaryArray.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "删除数据不能为空");
        }
        int depth = withChildrenDeep == null ? 1 : withChildrenDeep;
        primaryArray.forEach(object ->
            metaObjectService.deleteObjectWithChildren(
                tableId, CollectionsOpt.objectToMap(object), depth));
        return ResponseData.makeSuccessResponse("成功删除" + primaryArray.size() + "条");
    }

    @Operation(summary = "新增数据库表数据")
    @PostMapping("/{tableId}")
    @WrapUpResponseBody
    @MetadataJdbcTransaction
    public ResponseData saveObject(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "数据内容", required = true) @RequestBody JSONObject jsonObject,
            HttpServletRequest request) {
        checkUserOptPower(request, tableId);
        metaObjectService.saveObject(tableId, jsonObject);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除数据库表数据")
    @DeleteMapping("/{tableId}")
    @WrapUpResponseBody
    @MetadataJdbcTransaction
    public ResponseData deleteObject(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            HttpServletRequest request) {
        checkUserOptPower(request, tableId);
        Map<String, Object> parameters = collectRequestParameters(request);
        metaObjectService.deleteObject(tableId, parameters);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "根据自定义查询获取数据")
    @PostMapping("/sqlQuery")
    @WrapUpResponseBody
    @MetadataJdbcTransaction
    public JSONArray queryDatabaseBySql(
            @Parameter(description = "查询参数", required = true) @RequestBody JSONObject queryJson,
            HttpServletRequest request) {
        String databaseCode = queryJson.getString("database");
        checkUserOptPowerByDB(request, databaseCode);
        String sqlSen = queryJson.getString("sql");
        if (StringUtils.isBlank(sqlSen) || !sqlSen.startsWith("aescbc:") || !sqlSen.endsWith(":cipher")) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "查询语句格式不正确!");
        }
        sqlSen = SecurityOptUtils.decodeSecurityString(sqlSen);
        if (!StringUtils.startsWithIgnoreCase(sqlSen, "select")
            || StringUtils.containsAnyIgnoreCase(sqlSen, ";",
            "update", "delete", "insert", "drop", "create", "alter")) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "查询语句格式不正确!");
        }
        JSONObject params = queryJson.getJSONObject("params");
        if (params == null) {
            params = new JSONObject();
        }
        PageDesc pageDesc = null;
        Object pageSize = params.get("pageSize");
        if (pageSize != null && NumberBaseOpt.castObjectToInteger(pageSize, -1) > 0) {
            pageDesc = new PageDesc();
            pageDesc.setPageSize(NumberBaseOpt.castObjectToInteger(pageSize, -1));
            pageDesc.setPageNo(NumberBaseOpt.castObjectToInteger(params.get("pageNo"), 1));
        }
        if (pageDesc != null) {
            return metaObjectService.pageQueryDatas(databaseCode, sqlSen, params, pageDesc);
        }
        return metaObjectService.queryDatas(databaseCode, sqlSen, params);
    }

    @Operation(summary = "获取表字段的参照引用数据")
    @GetMapping("/refData/{tableId}/{columnCode}")
    @WrapUpResponseBody
    @MetadataJdbcTransaction
    public Map<String, String> getColumnRefDictionary(
            @Parameter(description = "表ID", required = true) @PathVariable String tableId,
            @Parameter(description = "字段代码", required = true) @PathVariable String columnCode,
            HttpServletRequest request) {
        MetaTable tableInfo = checkUserOptPower(request, tableId);
        String topUnit = resolveTopUnit(request, tableInfo);
        return metaObjectService.fetchColumnRefData(
            tableId, columnCode, topUnit, WebOptUtils.getCurrentLang(request));
    }


    private String resolveTopUnit(HttpServletRequest request, MetaTable tableInfo) {
        ResourceInfo resourceInfo = tableInfo == null ? null : metaDataCache.getResourceInfo(tableInfo.getResourceId());
        return resolveTopUnit(request, resourceInfo);
    }

    private String resolveTopUnit(HttpServletRequest request, ResourceInfo resourceInfo) {
        LoginInfo loginInfo = SessionDataUtils.getSessionLoginInfo(request);
        if (loginInfo != null && StringUtils.isNotBlank(loginInfo.getTopUnit())) {
            return loginInfo.getTopUnit();
        }
        return resourceInfo == null ? null : resourceInfo.getTopUnit();
    }


    private MetaTable checkUserOptPower(HttpServletRequest request, String tableId) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        if (tableInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "元数据表不存在");
        }
        ResourceInfo resourceInfo = metaDataCache.getResourceInfo(tableInfo.getResourceId());
        if (resourceInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "资源信息不存在");
        }
        applicationResourcesManager.assertResourcePower(resourceInfo.getResourceId(), userInfo.getUserCode());
        return tableInfo;
    }

    private void checkUserOptPowerByDB(HttpServletRequest request, String databaseCode) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        if (StringUtils.isBlank(databaseCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "数据库代码不能为空");
        }
        ResourceInfo resourceInfo = metaDataCache.getResourceInfo(databaseCode);
        if (resourceInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "资源信息不存在");
        }
        applicationResourcesManager.assertResourcePower(databaseCode, userInfo.getUserCode());
    }
}
