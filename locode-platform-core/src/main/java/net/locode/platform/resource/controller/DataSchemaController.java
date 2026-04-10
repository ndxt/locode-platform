package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.DataSchemaService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.vo.ColumnSchema;
import net.locode.platform.system.po.UserInfo;
import org.checkerframework.checker.units.qual.C;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * @author codefan
 */
@Tag(name = "数据模式接口", description = "数据模式接口")
@RestController
@RequestMapping("/res/schema")
public class DataSchemaController extends BaseController {

    @Autowired
    private DataSchemaService dataSchemaService;

    @Autowired
    private MetaDataCache metaDataCache;

    @Operation(summary = "生成参数驱动Sql的字段列表")
    @PostMapping(value = "/sqlColumns/{databaseId}")
    @WrapUpResponseBody
    public List<ColumnSchema> generateSqlColumn(@PathVariable("databaseId") String databaseId,
                                                @RequestBody String sqlSen,
                                                HttpServletRequest request)  {
        DataService sourceInfo = metaDataCache.getDataService(databaseId);
        if(sourceInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("dde.604.database_not_found", databaseId));
        }
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAnyTeamMember(sourceInfo.getTopUnit(), userInfo.getUserCode());
        Map<String, Object> params = collectRequestParameters(request);
        return dataSchemaService.generateSqlFields(databaseId, sqlSen, params);
    }

    @Operation(summary = "生成参数驱动SQL语句的参数名称列表")
    @PostMapping(value = "/sqlParams")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONArray generateParam(@RequestBody String sqlSen) {
        Set<String> params = dataSchemaService.generateSqlParams(sqlSen);
        JSONArray result = new JSONArray();
        for (String key : params) {
            result.add(Map.of("key", key, "value", ""));
        }
        return result;
    }

    @Operation(summary = "表字段字段列表")
    @PostMapping(value = "/tableColumns/{tableId}")
    @WrapUpResponseBody
    public List<ColumnSchema> generateSqlColumn(@PathVariable("tableId") String tableId,
                                                HttpServletRequest request)  {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        if(tableInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("dde.604.table_not_found", tableId));
        }
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        if(sourceInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("dde.604.database_not_found", tableInfo.getServiceId()));
        }
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAnyTeamMember(sourceInfo.getTopUnit(), userInfo.getUserCode());
        return dataSchemaService.generateTableColumns(tableInfo);
    }
}
