package net.locode.platform.dde.controller;


import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.dde.service.ApiDocumentManager;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "api接口规格文档；前端页面 按照项目 来展示")
@RestController
@RequestMapping(value = "/dde/doc")
public class ApiDocumentController extends DoApiController {

    @Autowired
    private ApiDocumentManager apiDocumentManager;

    @Operation(summary = "获取接口文档", description = "获取接口参数与桩数据")
    @GetMapping("/{optApiId}")
    @WrapUpResponseBody
    public JSONObject getApiDocument(
            @Parameter(description = "接口ID", required = true)
            @PathVariable String optApiId) {
        return apiDocumentManager.getApiDocument(optApiId);
    }

    @Operation(summary = "修改接口文档{params:\" \", fakeData:\" \"}", description = "修改接口参数与桩数据")
    @PutMapping("/{optApiId}")
    @WrapUpResponseBody
    public void updateApiDocument(
            @Parameter(description = "接口ID", required = true)
            @PathVariable String optApiId,
            @Parameter(description = "接口文档内容", required = true)
            @RequestBody JSONObject payload) {
        JSONObject extProps = payload.getJSONObject("extProps");
        Object fakeData = payload.get("fakeData");
        apiDocumentManager.updateApiDocument(optApiId, extProps, fakeData);
    }

}
