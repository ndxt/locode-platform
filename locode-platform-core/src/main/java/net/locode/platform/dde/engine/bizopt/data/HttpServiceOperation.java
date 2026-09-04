package net.locode.platform.dde.engine.bizopt.data;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Pretreatment;
import com.centit.support.file.FileType;
import com.centit.support.json.JSONOpt;
import com.centit.support.network.*;
import com.centit.support.xml.XMLObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.*;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.utils.*;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.HttpRespondData;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.hc.client5.http.classic.methods.HttpGet;
import org.apache.hc.client5.http.classic.methods.HttpPost;
import org.apache.hc.client5.http.classic.methods.HttpPut;
import org.apache.hc.client5.http.entity.mime.HttpMultipartMode;
import org.apache.hc.client5.http.entity.mime.MultipartEntityBuilder;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.core5.http.ClassicHttpResponse;
import org.apache.hc.core5.http.ContentType;
import org.apache.hc.core5.http.HttpException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

@Service("httpServiceOperation")
public class HttpServiceOperation implements BizOperation {
    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: http
     * HTTP(S) 服务调用
     * httpServiceId : "HTTP(S) 服务资源ID",
     * method : "get | post | put | delete，默认post",
     * url : "不是完整的 http(s):// url，是相对于服务 url 后面的 相对url",
     * timeOut :"超时设置：数字，单位 毫秒",
     * respondType : "响应处理方式: json | string | innerJson | file, 默认json",
     *               json —— 解析为JSON对象/数组, 不做 {code,message,data} 解包,
     *               string —— 保留响应原始字符串(HTML/纯文本), 可用于 htmlParse 解析,
     *               innerJson —— 解析为JSON并自动解包 {code,message,data}(Locode平台标准结构),
     *               file —— 将响应作为文件返回,
     * --- 下面是 通用参数"：
     * inheritParameter : "true|false, 是否继承参数",
     * parameters : {
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "请求参数名"，
     *        value: "express-string; 请求参数值",
     *      }
     *    ]
     *}
     * inheritHeader : "true|false, 是否继承Header",
     * headers : {
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "header名"，
     *        value: "express-string; header值",
     *      }
     *    ]
     *}
     * inheritCookie : "true|false, 是否继承Cookie",
     * cookies : {
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "cookie名"，
     *        value: "express-string; cookie值",
     *      }
     *    ]
     *}
     * --- 下面是 method =  "put | post 的情况下的参数"：
     * bodyType : " multipart | file | json | form | soap 请求体数据类型",
     * fileFieldName : "文件上传时，文件字段名 bodyType = file | multipart",
     * file : "文件数据，只有 bodyType = file | multipart 时有效"
     * body : {
     *     "__type__": "template",
     *     "value": "any"
     * }
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 HTTP(S) 服务返回的数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        //请求服务ip地址
        String serverIpAddressId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "httpServiceId", "");
        if (StringUtils.isBlank(serverIpAddressId))
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"http service Id"}, dataOptContext.getLocale()));
        //请求接口
        String interfaceAddress = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,  "url", null);
        if (StringUtils.isBlank(interfaceAddress))
            return BizOptUtil.createResponseData(0, 1, 500,
                    messageSource.getMessage("dde.611.interface_url_required", null, dataOptContext.getLocale()));
        DataService sourceInfo = metaDataCache.getDataService(serverIpAddressId);
        if (sourceInfo == null)
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PRECONDITION_FAILED,
                    messageSource.getMessage("dde.611.invalid_restful_service", null, dataOptContext.getLocale()));
        String transUrl = Pretreatment.mapUrlTemplateAsFormula(interfaceAddress, new BizModelJSONTransform(bizModel));
        //构建请求头数据
        Map<String, String> headers = new HashMap<>();
        String bodyType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,  "bodyType", "");
        String soapNameSpace = null;
        HttpExecutorContext baseHttpExecutorContext = getHttpClientContext(sourceInfo);
        int timeOut = OptNodeParamUtil.getIntParam(bizOptNode, varTrans,  "timeOut", -1);
        long resourceTimeout = -1L;
        if (sourceInfo.getExtProps() != null) {
            Map<String, String> extProps = CollectionsOpt.objectMapToStringMap(sourceInfo.getExtProps());
            for(Map.Entry<String, String> ent : extProps.entrySet()) {
                if(Strings.CI.equalsAny(ent.getKey(), //"Content-Type",
                        "Accept", "Accept-Encoding", "Accept-Language", "Connection",
                        "Host", "User-Agent", "Cache-Control", "Date", "Pragma",
                        "Trailer", "Transfer-Encoding", "Via", "Referer", "Cookie")) {
                    headers.put(ent.getKey(), ent.getValue());
                }
            }
            resourceTimeout = NumberBaseOpt.castObjectToLong(extProps.get("timeout"), -1L);
            soapNameSpace = extProps.get("soapNameSpace");
            if(Strings.CS.endsWith(soapNameSpace, "/")){
                soapNameSpace = soapNameSpace.substring(0, soapNameSpace.length() - 1);
            }
        }
        long effectiveTimeout = dataOptContext.effectiveTimeoutMillis(timeOut, resourceTimeout);
        dataOptContext.checkExecutionAllowed();
        HttpExecutorContext httpExecutorContext = effectiveHttpContext(baseHttpExecutorContext, effectiveTimeout);
        boolean inheritHeader = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "inheritHeader", false);
        if(inheritHeader){
            //noinspection unchecked
            Map<String, String> parentHeaders = (Map<String, String>) dataOptContext.getStackData(ConstantValue.REQUEST_HEADERS_TAG);
            if(parentHeaders!=null) {
                for(Map.Entry<String, String> ent : parentHeaders.entrySet()) {
                    //accept-language:"zh-CN,zh;q=0.9"
                    //x-auth-token:"e4fcbbb5-db3a-4b4c-a065-a261f7d4d8fa"
                    if("x-auth-token".equalsIgnoreCase(ent.getKey())) {
                        headers.put(ent.getKey(), ent.getValue());
                    } else if("accept-language".equalsIgnoreCase(ent.getKey())) {
                        headers.put(ent.getKey(), ent.getValue());
                    }
                }
            }
        }
        Map<String, Object> localHeaders = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "headers");
        if(localHeaders != null && !localHeaders.isEmpty()){
            headers.putAll(CollectionsOpt.objectMapToStringMap(localHeaders));
        }
        String requestServerAddress = sourceInfo.getDatabaseUrl();
        if(ConstantValue.SOAP_REQUEST_TYPE.equals(bodyType)){
            if(Strings.CS.startsWith(transUrl, "/")){
                transUrl = transUrl.substring(1);
            }
            int p = transUrl.indexOf(":");
            if(p>0) { // actionName : inputName
                headers.put("SOAPAction", soapNameSpace + "/" + transUrl.substring(0, p));
                transUrl = transUrl.substring(p + 1); // inputName
            }else {
                headers.put("SOAPAction", soapNameSpace + "/" + transUrl);
            }
        } else {
            requestServerAddress = sourceInfo.getDatabaseUrl() + transUrl;
        }
        httpExecutorContext.headers(headers);
        //构建请求cookies
        Map<String, String> cookies = new HashMap<>();
        boolean inheritCookies = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "inheritCookie", false);
        if(inheritCookies){
            //noinspection unchecked
            Map<String, String> parentCookies = (Map<String, String>) dataOptContext.getStackData(ConstantValue.REQUEST_COOKIES_TAG);
            if(parentCookies!=null)
                cookies.putAll(parentCookies);
        }
        Map<String, Object> localCookies = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "cookies");
        if(localCookies !=null && !localCookies.isEmpty()){
            cookies.putAll(CollectionsOpt.objectMapToStringMap(localCookies));
        }
        httpExecutorContext.cookies(cookies);
        //获取请求参数
        Map<String, Object> requestParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "parameters");
        boolean inheritParams = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans,"inheritParameter", false);
        if(inheritParams){
            requestParams = CollectionsOpt.unionTwoMap(requestParams,
                    CollectionsOpt.objectToMap(dataOptContext.getStackData(ConstantValue.REQUEST_PARAMS_TAG)));
        }
        //请求方式
        String method = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,  "method", "post").toLowerCase();
        // respondType 响应处理方式；兼容旧字段 autoUnpack/returnAsFile
        String respondType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "respondType", "json");
        HttpRespondData respond = null;
        switch (method) {
            case "post", "put" -> {
                if(ConstantValue.MULTIPART_REQUEST_TYPE.equals(bodyType)){
                    FileDataSet fileDataSet = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "file");
                    Object requestBody = OptNodeParamUtil.getParam(bizOptNode, varTrans, "body");
                    String fieldName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,  "fileFieldName", "file");
                    MultipartEntityBuilder builder = buildMultiPartEntity(requestBody, Map.of(fieldName, fileDataSet), dataOptContext);
                    saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, requestParams, fileDataSet);
                    if("put".equals(method)){
                        HttpPut httpPut = new HttpPut(UrlOptUtils.appendParamsToUrl(requestServerAddress, requestParams));
                        httpPut.setHeader("Content-Type", "multipart/form-data; boundary=" + HttpExecutor.BOUNDARY);
                        httpPut.setEntity(builder.build());
                        respond = stringToRespondData(HttpExecutor.httpExecute(httpExecutorContext, httpPut), respondType);
                    } else {
                        HttpPost httpPost = new HttpPost(UrlOptUtils.appendParamsToUrl(requestServerAddress, requestParams));
                        httpPost.setHeader("Content-Type", "multipart/form-data; boundary=" + HttpExecutor.BOUNDARY);
                        httpPost.setEntity(builder.build());
                        respond = stringToRespondData(HttpExecutor.httpExecute(httpExecutorContext, httpPost), respondType);
                    }
                } else if (ConstantValue.FILE_REQUEST_TYPE.equals(bodyType)) { // 发送文件（附件）的请求
                    FileDataSet fileInfo = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "file");
                    if (fileInfo == null){
                        return BizOptUtil.createResponseData(0, 1,
                                ObjectException.DATA_NOT_FOUND_EXCEPTION,
                                messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
                    }
                    saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, requestParams, fileInfo);
                    try (InputStream fileIS = fileInfo.getFileInputStream()) {
                        if (fileIS != null) {
                            if("put".equals(method)){
                            respond = stringToRespondData(HttpExecutor.inputStreamUploadPut(httpExecutorContext,
                                        UrlOptUtils.appendParamsToUrl(requestServerAddress, requestParams),
                                        new DdeDeadlineInputStream(fileIS, dataOptContext),
                                        "file", ContentType.APPLICATION_OCTET_STREAM, fileInfo.getFileName()), respondType);
                            } else {
                                respond = stringToRespondData(HttpExecutor.inputStreamUpload(httpExecutorContext,
                                        UrlOptUtils.appendParamsToUrl(requestServerAddress, requestParams),
                                        new DdeDeadlineInputStream(fileIS, dataOptContext),
                                        "file", ContentType.APPLICATION_OCTET_STREAM, fileInfo.getFileName()), respondType);
                            }
                        }
                    }
                } else { // json 或者 form
                    Object requestBody = OptNodeParamUtil.getParam(bizOptNode, varTrans, "body");
                    if("put".equals(method)){
                        if (ConstantValue.FORM_REQUEST_TYPE.equals(bodyType)) {
                            saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, requestParams, requestBody);
                            respond = stringToRespondData(HttpExecutor.formPut(httpExecutorContext,
                                    UrlOptUtils.appendParamsToUrl(requestServerAddress, requestParams), requestBody), respondType);
                        } else if (ConstantValue.SOAP_REQUEST_TYPE.equals(bodyType)) {
                            // WEB SERVICE 请求， 对返回的内容进行 处理
                            String xmlEntity = buildSoapXml(soapNameSpace, transUrl, requestBody, requestParams);
                            saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, null, xmlEntity);
                            respond = HttpRespondData.dataOf(XMLObject.xmlStringToObject(
                                    HttpExecutor.xmlPut(httpExecutorContext, requestServerAddress, xmlEntity)));
                        } else {
                            saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, requestParams, requestBody);
                            respond = stringToRespondData(HttpExecutor.jsonPut(httpExecutorContext,
                                    UrlOptUtils.appendParamsToUrl(requestServerAddress, requestParams), requestBody), respondType);
                        }
                    } else {
                        if (ConstantValue.FORM_REQUEST_TYPE.equals(bodyType)) {
                            saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, requestParams, requestBody);
                            respond = stringToRespondData(HttpExecutor.formPost(httpExecutorContext,
                                    UrlOptUtils.appendParamsToUrl(requestServerAddress, requestParams), requestBody, false), respondType);
                        } else if (ConstantValue.SOAP_REQUEST_TYPE.equals(bodyType)) {
                            // WEB SERVICE 请求， 对返回的内容进行 处理
                            String xmlEntity = buildSoapXml(soapNameSpace, transUrl, requestBody, requestParams);
                            saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, null, xmlEntity);
                            respond = HttpRespondData.dataOf(XMLObject.xmlStringToObject(
                                    HttpExecutor.xmlPost(httpExecutorContext, requestServerAddress, xmlEntity)));
                        } else {
                            saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, requestParams, requestBody);
                            respond = stringToRespondData(HttpExecutor.jsonPost(httpExecutorContext,
                                    UrlOptUtils.appendParamsToUrl(requestServerAddress, requestParams), requestBody, false), respondType);
                        }
                    }
                }
            }
            case "get" -> {
                saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, requestParams, null);
                if("file".equals(respondType)){
                    FileDataSet fileDataSet = fetchFileDataSetByUrl(httpExecutorContext, requestServerAddress, requestParams,
                        dataOptContext);
                    dataOptContext.markOutputChecked(fileDataSet.getData(), 1, fileDataSet.getFileSize());
                    bizModel.putDataSet(bizOptNode.getId(), fileDataSet);
                    return BizOptUtil.createResponseSuccessData(1);
                }
                respond = stringToRespondData(HttpExecutor.simpleGet(httpExecutorContext, requestServerAddress, requestParams), respondType);
                if (respond.getCode() != ResponseData.RESULT_OK && respond.getCode() != ResponseData.HTTP_OK) {
                    return BizOptUtil.createResponseData(0, 1, respond.getCode(), respond.getMessage());
                }
            }
            case "delete" -> {
                saveDebugLog(bizOptNode, dataOptContext, requestServerAddress, requestParams, null);
                respond = stringToRespondData(HttpExecutor.simpleDelete(httpExecutorContext, requestServerAddress, requestParams), respondType);
            }
            default -> {
                return BizOptUtil.createResponseData(0, 1, 500,
                        messageSource.getMessage("dde.611.invalid_request", null, dataOptContext.getLocale()));
            }
        }
        if (respond != null) {
            Object dataSet;
            if(respond.getData() == null){
                dataSet = respond.toResponseData();
            } else{
                dataSet = respond.getData();
            }

            dataOptContext.checkOutputForPublication(dataSet, 1);
            bizModel.putDataSet(bizOptNode.getId(), dataSet);
            if("innerJson".equals(respondType)) {
                return BizOptUtil.createResponseData(1, 0, respond.getCode(), respond.getMessage());
            } else {
                return BizOptUtil.createResponseSuccessData(1);
            }
        } else {
            return BizOptUtil.createResponseData(0, 1, ResponseData.ERROR_OPERATION,
                    messageSource.getMessage("dde.604.no_data", null, dataOptContext.getLocale()));
        }
    }

    private void saveDebugLog(OptNode bizOptNode, DataOptContext dataOptContext,
                              String url, Map<String, Object> requestParams, Object requestBody){
        //debug模式下，添加put 和 post 的日志
        if(ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType()) ||
                ConstantValue.LOGLEVEL_TYPE_DEBUG == dataOptContext.getLogLevel() ||
                (ConstantValue.LOGLEVEL_TYPE_INFO == dataOptContext.getLogLevel()
                        && ConstantValue.LOGLEVEL_TYPE_DEBUG == bizOptNode.getLogLevel()) ) {
            CallApiLogDetail detailLog = BizOptUtil.createLogDetail(bizOptNode, dataOptContext);
            Map<String, Object> paramsMap = CollectionsOpt.createHashMap(
                    "url", SensitiveDataRedactor.redactUrl(url),
                    "requestParameterNames", SensitiveDataRedactor.parameterNames(requestParams));
            if(requestBody != null){
                if(requestBody instanceof FileDataSet fileDataSet){
                    paramsMap.put("requestBody", "[file data omitted]");
                }else {
                    paramsMap.put("requestBody", requestBody);
                }
            }
            detailLog.setLogInfo(SensitiveDataRedactor.toSafeJson(
                paramsMap, dataOptContext.getRedactionPolicy()));
        }
    }

    private HttpRespondData stringToRespondData(String jsonStr, String respondType){
        // string：保留响应原始字符串（HTML/纯文本），不做 JSON 解析
        if ("string".equals(respondType)) {
            return HttpRespondData.stringOfJson(jsonStr);
        }
        // innerJson：解析为 JSON 并自动解包 {code,message,data}
        if ("innerJson".equals(respondType)) {
            return HttpRespondData.valueOfJson(jsonStr);
        }
        // json（默认）：解析为 JSON，不解包
        return HttpRespondData.dataOfJson(jsonStr);
    }

    private String buildSoapXml(String soapNameSpace, String actionName, Object requestBody, Map<String, Object> requestParams){
        if(requestBody instanceof Map<?, ?> requestBodyMap) {
            if (!requestBodyMap.isEmpty())
                return SoapWsdlParser.buildSoapXml(soapNameSpace, actionName, requestBody);
        }
        return SoapWsdlParser.buildSoapXml(soapNameSpace, actionName, requestParams);
    }

    private HttpExecutorContext getHttpClientContext(DataService databaseInfo) throws Exception {
        if (databaseInfo != null) {
            HttpExecutorContext executorContext = AbstractSourceConnectThreadHolder.fetchHttpContext(databaseInfo);
            if (executorContext != null) {
                return executorContext;
            }
        }
        return HttpExecutorContext.create();
    }

    /** 有限 timeout 使用本次请求专用 client，避免污染资源级共享 context。 */
    private static HttpExecutorContext effectiveHttpContext(HttpExecutorContext base, long timeoutMillis) {
        if (timeoutMillis < 0) {
            return base;
        }
        int timeoutSeconds = (int) Math.min(Integer.MAX_VALUE,
            Math.max(1L, (timeoutMillis + 999L) / 1000L));
        HttpExecutorContext context = HttpExecutorContext.create()
            .timeout(timeoutSeconds)
            .enableSSL(base.isUseSSL())
            .enableCookie(base.isStoreCookie());
        if (base.getHttpContext() != null) {
            context.context(base.getHttpContext());
        }
        if (base.getHttpProxy() != null) {
            context.proxy(base.getHttpProxy());
        }
        return context;
    }

    private static FileDataSet fetchFileDataFromResponse(final ClassicHttpResponse response,
                                                         DataOptContext context) throws IOException, HttpException {
        org.apache.hc.core5.http.Header[] contentTypeHeader = response.getHeaders("Content-Type");
        if (contentTypeHeader == null || contentTypeHeader.length < 1 ||
                Strings.CS.indexOf( contentTypeHeader[0].getValue(), "text/") >= 0) {
            String responseContent = StringResponseHandler.UTF8StringHandler
                    .handleResponse(response);
            throw new ObjectException(responseContent);
        }
        String fileName = HttpExecutor.extraFileName(response);
        FileDataSet fileDataSet = new FileDataSet();
        try (InputStream inputStream = new DdeDeadlineInputStream(InputStreamResponseHandler.INSTANCE
                .handleResponse(response), context)) {
            int available = inputStream.available();
            int initialCapacity = available < 0 ? 8192 : Math.min(available + 10, 1024 * 1024);
            ByteArrayOutputStream outputStream = new ByteArrayOutputStream(initialCapacity);
            long maxBytes = context.getExecutionLimits() == null
                ? DataOptExecutionLimits.UNLIMITED : context.getExecutionLimits().getMaxBytes();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = inputStream.read(buffer)) >= 0) {
                if (read > 0) {
                    if (maxBytes >= 0 && outputStream.size() > maxBytes - read) {
                        throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED,
                            I18nSupport.getMessage("dde.704.http_file_response_exceeds_limit"));
                    }
                    outputStream.write(buffer, 0, read);
                }
            }
            fileDataSet.setFileContent(fileName, outputStream.size(), outputStream);
        }
        return fileDataSet;
    }

    private FileDataSet fetchFileDataSetByUrl(HttpExecutorContext executorContext, String uri,
                                              Map<String, Object> queryParam,
                                              DataOptContext context) throws IOException {
        HttpGet httpGet = new HttpGet(UrlOptUtils.appendParamsToUrl(uri, queryParam));
        boolean createSelfClient = executorContext.getHttpclient() == null;
        CloseableHttpClient httpClient = createSelfClient? HttpExecutor.createHttpClient(executorContext):
                executorContext.getHttpclient();
        // 添加对应的参数设置
        HttpExecutor.prepareHttpRequest(executorContext, httpGet);
        try {
            FileDataSet fileDataSet = httpClient.execute(httpGet, executorContext.getHttpContext(),
                response -> fetchFileDataFromResponse(response, context));
            if(StringUtils.isBlank(fileDataSet.getFileName())){
                fileDataSet.setFileName(UrlOptUtils.fetchFilenameFromUrl(uri));
            }
            return fileDataSet;
        } catch (IOException e) {
            throw new ObjectException(e.getMessage(), e);
        } finally {
            if (createSelfClient) {
                httpClient.close();
            }
        }
    }

    private static MultipartEntityBuilder buildMultiPartEntity(Object requestBody, Map<String, FileDataSet> files,
                                                               DataOptContext context) throws IOException {
        MultipartEntityBuilder builder = MultipartEntityBuilder.create();
        builder.setMode(HttpMultipartMode.LEGACY);
        builder.setBoundary(HttpExecutor.BOUNDARY);
        if(requestBody instanceof Map) {
            Map<String, Object> formObjects = CollectionsOpt.objectToMap(requestBody);
            if (formObjects != null) {
                ContentType contentType = ContentType.create("text/plain", StandardCharsets.UTF_8);
                for (Map.Entry<String, Object> param : formObjects.entrySet()) {
                    builder.addTextBody(param.getKey(),
                            JSONOpt.objectToJSONString(param.getValue()), contentType);
                }
            }
        }
        if(!files.isEmpty()){
            for(Map.Entry<String, FileDataSet> ent : files.entrySet()){
                String contentType = FileType.getFileMimeType(ent.getValue().getFileName());
                try (InputStream inputStream = new DdeDeadlineInputStream(ent.getValue().getFileInputStream(), context)) {
                    builder.addBinaryBody(ent.getKey(), inputStream,
                            ContentType.create(contentType),
                            ent.getValue().getFileName());
                }
            }
        }
        return builder;
    }

}
