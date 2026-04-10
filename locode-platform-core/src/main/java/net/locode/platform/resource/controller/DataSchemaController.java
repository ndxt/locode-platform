package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONArray;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.resource.service.DataSchemaService;
import net.locode.platform.resource.vo.ColumnSchema;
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

    private final DataSchemaService dataSchemaService;

    @Autowired
    public DataSchemaController(DataSchemaService dataSchemaService) {
        this.dataSchemaService = dataSchemaService;
    }

    @Operation(summary = "生成参数驱动Sql的字段列表")
    @RequestMapping(value = "/sqlColumns/{databaseId}", method = {RequestMethod.POST})
    @WrapUpResponseBody
    public List<ColumnSchema> generateSqlColumn(@PathVariable("databaseId") String databaseId,
                                                @RequestBody String sqlSen,
                                                HttpServletRequest request)  {
        Map<String, Object> params = collectRequestParameters(request);
        return dataSchemaService.generateSqlFields(databaseId, sqlSen, params);
    }

    @Operation(summary = "生成参数驱动SQL语句的参数名称列表")
    @Parameter(name = "sql", description = "查询SQL", required = true)
    @RequestMapping(value = "/sqlParams", method = {RequestMethod.POST})
    @WrapUpResponseBody
    public JSONArray generateParam(@RequestBody String sqlSen) {
        Set<String> params = dataSchemaService.generateSqlParams(sqlSen);
        JSONArray result = new JSONArray();
        for (String key : params) {
            result.add(Map.of("key", key, "value", ""));
        }
        return result;
    }
}
