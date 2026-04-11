package net.locode.platform.dde.controller;


import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.json.JSONTransformer;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.dde.engine.RouteMetadata;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.JsonResultUtils;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.Date;
import java.util.List;

/**
 * @author codefan@sina.com
 */
@Tag(name ="API桩数据，测试服务")
@RestController
@RequestMapping(value = "/dde/fake")
public class ApiFakeController extends DoApiController {
    @Autowired
    private RouteMetadata routeMetadata;

    /**
     * fake数据----------用于给第三方测试时使用
     */
    protected void returnFakeData(String optApiId, String taskType, List<String> urlParams,
                                HttpServletRequest request, HttpServletResponse response) throws IOException {
        UserInfo userDetails = SessionDataUtils.getSessionUser(request);

        // 获取接口信息
        OptApiInfo optApiInfo;
        Date apiPublishTime = optApiInfoManager.getApiPublishTime(optApiId);
        if(apiPublishTime==null){
            optApiCachedMap.remove(optApiId);
            optApiInfo = null;
        } else {
            OptApiInfo cachedApi = optApiCachedMap.get(optApiId);
            if (cachedApi == null || DatetimeOpt.compareTwoDate(apiPublishTime, cachedApi.getPublishTime()) != 0) {
                cachedApi = optApiInfoManager.getOptApiInfo(optApiId);
                optApiCachedMap.put(optApiId, cachedApi);
            }
            optApiInfo = cachedApi;
        }
        if (optApiInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    getI18nMessage("dde.604.api_not_found", request, optApiId));
        }
        if (ConstantValue.TASK_TYPE_MSG.equals(optApiInfo.getTaskType())) {
            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                    getI18nMessage("dde.405.method_not_support", request, optApiId));
        }
        if (!taskType.equals(optApiInfo.getTaskType()) &&
                !ConstantValue.TASK_TYPE_TIMER.equals(optApiInfo.getTaskType())) {
            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                    getI18nMessage("dde.405.request_type_not_match", request, optApiId));
        }
        //权限判断
        judgePower(optApiInfo.getTopUnit(), optApiId, userDetails, request);
        DataOptContext dataOptContext = makeDataOptContext(userDetails,
                optApiInfo, ConstantValue.RUN_TYPE_NORMAL, taskType, urlParams, request);
        // 调用DDE数据执行引擎
        String fakeDataStr = optApiInfo.getFakeData();
        if(StringUtils.isBlank(fakeDataStr)){
            JsonResultUtils.writeOriginalObject(ResponseData.successResponse, response);
            return;
        }
        Object fakeDataTemp = fakeDataStr;
        if(fakeDataStr.startsWith("{") || fakeDataStr.startsWith("[")){
            fakeDataTemp = JSON.parse(fakeDataStr);
        }
        Object fakeData = JSONTransformer.transformer(fakeDataTemp, dataOptContext.toJSONObject());
        JsonResultUtils.writeOriginalObject(fakeData, response);
    }

    @GetMapping(value = "/**")
    @Operation(summary = "桩数据：立即执行任务GET")
    public void runGetFakeData(HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        Pair<String, List<String>> apiInfo = routeMetadata.mapUrlToApiId(request.getRequestURI(),
                "GET");
        if(apiInfo == null){
            throw new ObjectException(ResponseData.HTTP_NOT_FOUND,
                I18nSupport.getMessage("dde.604.api_not_found_by_uri", "GET", request.getRequestURI().replaceAll("[\\r\\n]", "")));
        }
        returnFakeData(apiInfo.getLeft(), ConstantValue.TASK_TYPE_GET,
                null, request, response);
    }

    @PostMapping(value = "/**")
    @Operation(summary = "桩数据：立即执行任务POST")
    public void runPostFakeData(HttpServletRequest request,
                                         HttpServletResponse response) throws IOException {
        Pair<String, List<String>> apiInfo = routeMetadata.mapUrlToApiId(request.getRequestURI(),
                "POST");
        if(apiInfo == null){
            throw new ObjectException(ResponseData.HTTP_NOT_FOUND,
                I18nSupport.getMessage("dde.604.api_not_found_by_uri", "POST", request.getRequestURI().replaceAll("[\\r\\n]", "")));
        }
        returnFakeData(apiInfo.getLeft(), ConstantValue.TASK_TYPE_POST,
                null, request, response);
    }

    @PutMapping(value = "/**")
    @Operation(summary = "桩数据：立即执行任务PUT")
    public void runPutFakeData(HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        Pair<String, List<String>> apiInfo = routeMetadata.mapUrlToApiId(request.getRequestURI(),
                "PUT");
        if(apiInfo == null){
            throw new ObjectException(ResponseData.HTTP_NOT_FOUND,
                I18nSupport.getMessage("dde.604.api_not_found_by_uri", "PUT", request.getRequestURI().replaceAll("[\\r\\n]", "")));
        }
        returnFakeData(apiInfo.getLeft(), ConstantValue.TASK_TYPE_PUT,
                null, request, response);
    }

    @DeleteMapping(value = "/**")
    @Operation(summary = "桩数据：立即执行任务DELETE")
    public void runDelFakeData(HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        Pair<String, List<String>> apiInfo = routeMetadata.mapUrlToApiId(request.getRequestURI(),
                "DELETE");
        if(apiInfo == null){
            throw new ObjectException(ResponseData.HTTP_NOT_FOUND,
                I18nSupport.getMessage("dde.604.api_not_found_by_uri", "DELETE", request.getRequestURI().replaceAll("[\\r\\n]", "")));
        }
        returnFakeData(apiInfo.getLeft(), ConstantValue.TASK_TYPE_DELETE,
                null, request, response);
    }
}
