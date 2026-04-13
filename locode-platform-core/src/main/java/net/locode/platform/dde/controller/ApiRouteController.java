package net.locode.platform.dde.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.dde.engine.RouteMetadata;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.List;

@Tag(name = "api网关", description = "api网关 - gateway")
@RestController
@RequestMapping(value = "/dde/gateway")
public class ApiRouteController extends DoApiController {

    @Autowired
    private RouteMetadata routeMetadata;

    /**
     * url中的 第一个变量为topUnit 形如 /api/topUnit/模块/字模块/方法名
     * @param request HttpServletRequest
     * @param response HttpServletResponse
     * @throws IOException IO异常
     */
    @GetMapping(value = "/**")
    @Operation(summary = "执行get方法")
    public void doGetApi(HttpServletRequest request,
                         HttpServletResponse response) throws IOException {
        Pair<String, List<String>> apiInfo = routeMetadata.mapUrlToApiId(request.getRequestURI(),
            "GET");
        if(apiInfo == null){
            throw new ObjectException(ResponseData.HTTP_NOT_FOUND,
                I18nSupport.getMessage("dde.604.api_not_found_by_uri", "GET", request.getRequestURI().replaceAll("[\\r\\n]", "")));
        }
        returnObject(apiInfo.getLeft(), ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_GET,
            apiInfo.getRight(), request, response);
    }

    @PostMapping(value = "/**")
    @Operation(summary = "发布：立即执行任务POST")
    public void runPostTaskExchange(HttpServletRequest request,
                                    HttpServletResponse response) throws IOException {
        Pair<String, List<String>> apiInfo = routeMetadata.mapUrlToApiId(request.getRequestURI(),
            "POST");
        if(apiInfo == null){
            throw new ObjectException(ResponseData.HTTP_NOT_FOUND,
                I18nSupport.getMessage("dde.604.api_not_found_by_uri", "POST", request.getRequestURI().replaceAll("[\\r\\n]", "")));
        }
        returnObject(apiInfo.getLeft(), ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_POST,
            apiInfo.getRight(), request, response);
    }

    @PutMapping(value = "/**")
    @Operation(summary = "发布：立即执行任务PUT")
    public void runPutTaskExchange(HttpServletRequest request,
                                   HttpServletResponse response) throws IOException {
        Pair<String, List<String>> apiInfo = routeMetadata.mapUrlToApiId(request.getRequestURI(),
            "PUT");
        if(apiInfo == null){
            throw new ObjectException(ResponseData.HTTP_NOT_FOUND,
                I18nSupport.getMessage("dde.604.api_not_found_by_uri", "PUT", request.getRequestURI().replaceAll("[\\r\\n]", "")));
        }
        returnObject(apiInfo.getLeft(), ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_PUT,
            apiInfo.getRight(), request, response);
    }

    @DeleteMapping(value = "/**")
    @Operation(summary = "发布：立即执行任务DELETE")
    public void runDelTaskExchange(HttpServletRequest request,
                                   HttpServletResponse response) throws IOException {
        Pair<String, List<String>> apiInfo = routeMetadata.mapUrlToApiId(request.getRequestURI(),
            "DELETE");
        if(apiInfo == null){
            throw new ObjectException(ResponseData.HTTP_NOT_FOUND,
                I18nSupport.getMessage("dde.604.api_not_found_by_uri", "DELETE", request.getRequestURI().replaceAll("[\\r\\n]", "")));
        }
        returnObject(apiInfo.getLeft(), ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_DELETE,
            apiInfo.getRight(), request, response);
    }

}
