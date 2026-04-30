package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.*;
import com.centit.support.common.DateTimeSpan;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.image.ImageOpt;
import com.centit.support.json.JSONTransformDataSupport;
import com.centit.support.json.JSONTransformer;
import lombok.Getter;
import lombok.Setter;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.framework.common.I18nAdaptorSupport;
import org.apache.commons.lang3.StringUtils;

import java.awt.*;
import java.util.*;
import java.util.List;

/**
 * 业务处理节点描述
 *   "id":"VKRRQwV5",
 *   "type":"crossCalc",
 *   "name":"跨行计算，仅仅用于记录到日志中",
 *   "exceptionAsError":true,
 *   "logLevel": "debug",
 *   "description":"组件的描述，这个属性后台并不需要",
 *   "callParams": {
 *   }
 */
@Getter
public class OptNode {
    private final String id;
    private final String type;
    private final String name;
    private final boolean exceptionAsError;
    //目前只有在api的logLevel为info，节点的logLevel为debug，才有意义
    private final int logLevel;

    /**
     * 节点的入度， 默认为0，仅用于参数依赖时
     */
    @Setter
    private int indegree;
    private final JSONObject callParams;

    public OptNode(JSONObject nodeJson) {
        this.id = nodeJson.getString("id");
        this.type = nodeJson.getString("type");
        this.name = nodeJson.getString("name");
        this.indegree = 0;
        this.exceptionAsError = BooleanBaseOpt.castObjectToBoolean(nodeJson.get("exceptionAsError"), true);
        String logLevelTag = nodeJson.getString("logLevel");
        if("debug".equals(logLevelTag)) {
            this.logLevel = ConstantValue.LOGLEVEL_TYPE_DEBUG;
        } else if("info".equals(logLevelTag)) {
            this.logLevel = ConstantValue.LOGLEVEL_TYPE_INFO;
        }else {
            this.logLevel = ConstantValue.LOGLEVEL_TYPE_ERROR;
        }
        this.callParams = nodeJson.getJSONObject("callParams");
    }

    /**
     * 获取模块调用参数， 参数的形式如下：
     *  {
     *      param0: "常量值1，这种情况直接返回"，
     *      param2: { //这是一个复杂的值说明，所以下面分多钟情况说明，它们通过类型区分：
     *          "__type__": "template",
     *          "value": "这是一个计算表达式",
     *      },
     *      param3: { //
     *          "__type__": "variable",
     *          "value": "变量， 数据集就用这个",
     *      },
     *      param4: {
     *          "__type__": "json-string",
     *          "value": "[{json字符串}]"
     *      },
     *      param5: {
     *          "__type__": "json-string-template",
     *          "value": "[{json 模版字符串}]"
     *      }
     *      param6: {
     *          "__type__": "list-as-map",
     *          "value": [
     *           {  key: "map的key"，
     *              value: "map的value, 递归调用",
     *              template : "模版，优先级高于value"
     *            }
     *          ]
     *      }
     *  }
     * @param varTrains 变量转换器
     * @param value 参数值
     * @return 参数值
     */
    private Object fetchValue(JSONTransformDataSupport varTrains, Object value){
        if(value instanceof JSONObject jsonObject){
            String type = jsonObject.getString("__type__");
            if(StringUtils.isBlank(type)){
                type = "raw";
            }
            switch (type) {
                case "template": {
                    Object expression = jsonObject.get("value");
                    return JSONTransformer.transformer(expression, varTrains);
                }
                case "variable": { // __type__ :template, value: =template
                    String variable = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    return varTrains.attainExpressionValue(variable);
                }
                case "variable-template": {
                    String variable = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    return JSONTransformer.transformer(varTrains.attainExpressionValue(variable), varTrains);
                }
                case "json-string": {
                    String jsonString = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    return JSON.parse(jsonString);
                }
                case "json-string-template": {
                    String jsonString = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    return JSONTransformer.transformer(JSON.parse(jsonString), varTrains);
                }
                case "list-as-map": {
                    JSONArray listAsMapArray = jsonObject.getJSONArray("value");
                    JSONObject resultMap = new JSONObject();
                    if (listAsMapArray != null) {
                        for (int i = 0; i < listAsMapArray.size(); i++) {
                            JSONObject item = listAsMapArray.getJSONObject(i);
                            String key = item.getString("key");
                            if(StringUtils.isNotBlank(key)) {
                                Object expressionValue = item.get("template");
                                if (expressionValue != null) {
                                    resultMap.put(key, JSONTransformer.transformer(expressionValue, varTrains));
                                } else {
                                    resultMap.put(key, fetchValue(varTrains, item.get("value")));
                                }
                            }
                        }
                    }
                    return resultMap;
                }
                case "fileId": {
                    return jsonObject;
                }
                default: {// "raw"
                    JSONObject valueJson = new JSONObject();
                    for(Map.Entry<String, Object> entry : jsonObject.entrySet()) {
                        valueJson.put(entry.getKey(), fetchValue(varTrains, entry.getValue()));
                    }
                    return valueJson;
                }
            }
        }

        if(value instanceof JSONArray jsonArray){
            JSONArray valueArray = new JSONArray();
            for (Object o : jsonArray) {
                valueArray.add(fetchValue(varTrains, o));
            }
            return valueArray;
        }
        return value;
    }

    public Object getParam(JSONTransformDataSupport varTrains, String paramName) {
        return fetchValue(varTrains, callParams.get(paramName));
    }

    public String getStringParam(JSONTransformDataSupport varTrains, String paramName, String defaultValue) {
        return StringBaseOpt.castObjectToString(getParam(varTrains, paramName), defaultValue);
    }
    public Number getNumberParam(JSONTransformDataSupport varTrains, String paramName, Number defaultValue) {
        Number num =  NumberBaseOpt.castObjectToNumber(getParam(varTrains, paramName));
        return num == null ? defaultValue : num;
    }
    public int getIntParam(JSONTransformDataSupport varTrains, String paramName, int defaultValue) {
        return NumberBaseOpt.castObjectToInteger(getParam(varTrains, paramName), defaultValue);
    }
    public long getLongParam(JSONTransformDataSupport varTrains, String paramName, long defaultValue) {
        return NumberBaseOpt.castObjectToLong(getParam(varTrains, paramName), defaultValue);
    }
    public double getDoubleParam(JSONTransformDataSupport varTrains, String paramName, double defaultValue){
        return NumberBaseOpt.castObjectToDouble(getParam(varTrains, paramName), defaultValue);
    }
    public float getFloatParam(JSONTransformDataSupport varTrains, String paramName, float defaultValue){
        return NumberBaseOpt.castObjectToFloat(getParam(varTrains, paramName), defaultValue);
    }
    public Date getDateParam(JSONTransformDataSupport varTrains, String paramName, Date defaultValue){
        Date date = DatetimeOpt.castObjectToDate(getParam(varTrains, paramName));
        return date == null ? defaultValue : date;
    }
    public Boolean getBooleanParam(JSONTransformDataSupport varTrains, String paramName, Boolean defaultValue){
        return BooleanBaseOpt.castObjectToBoolean(getParam(varTrains, paramName), defaultValue);
    }
    public Color getColorParam(JSONTransformDataSupport varTrains, String paramName, Color defaultValue){
        return ImageOpt.castObjectToColor(getParam(varTrains, paramName), defaultValue);
    }

    public Map<String, Object> getMapParam(JSONTransformDataSupport varTrains, String paramName){
         Object obj = getParam(varTrains, paramName);
         if(obj == null) return null;
         if(obj instanceof JSONObject jsonObject){
             return  jsonObject;
         }
         return CollectionsOpt.objectToMap(obj);
    }

    public JSONObject getJsonObjectParam(JSONTransformDataSupport varTrains, String paramName){
        Object obj = getParam(varTrains, paramName);
        if(obj == null) return null;
        if(obj instanceof JSONObject jsonObject){
            return  jsonObject;
        }
        return JSONObject.from(CollectionsOpt.objectToMap(obj));
    }

    /* 如果前台无法输入字符串数组，则用这个方法获取参数
      private static String extraStringValue(Object obj, String fieldName){
        if(obj instanceof Map<?,?> objMap){
            Object v = objMap.get(fieldName);
            if(v != null) {
                return StringBaseOpt.castObjectToString(v);
            }
        }
        return StringBaseOpt.castObjectToString(obj);
    }*/
    public List<String> getStringListParam(JSONTransformDataSupport varTrains, String paramName){
        Object obj = getParam(varTrains, paramName);
        if(obj == null){
            return  null;
        }
        List<String> list = new ArrayList<>();
        if(obj instanceof JSONArray jsonArray){
            for (Object o : jsonArray){
                list.add(StringBaseOpt.castObjectToString(o));
            }
        }
        if(obj instanceof Collection<?> arr){
            for (Object o : arr){
                list.add(StringBaseOpt.castObjectToString(o));
            }
        }
        list.add(StringBaseOpt.castObjectToString(obj));
        return list;
    }

    public JSONArray getArrayParam(JSONTransformDataSupport varTrains, String paramName){
        Object obj = getParam(varTrains, paramName);
        if(obj instanceof JSONArray jsonArray){
            return  jsonArray;
        }
        if(obj instanceof Collection<?> arr){
            return new JSONArray(arr);
        }
        if(obj!=null){
            return new JSONArray(obj);
        }
        return null;
    }

    public Map<String, String> getStringMapParam(JSONTransformDataSupport varTrains, String paramName){
        Map<String, Object> obj = getMapParam(varTrains, paramName);
        if(obj== null){
            return  null;
        }
        return CollectionsOpt.objectMapToStringMap(obj);
    }

    public DateTimeSpan getDateTimeSpanParam(JSONTransformDataSupport varTrains, String paramName, DateTimeSpan defaultValue){
        Object obj = getParam(varTrains, paramName);
        if(obj ==null) return defaultValue;
        return new DateTimeSpan(StringBaseOpt.castObjectToString(obj));
    }

    private static FileDataSet fetchFileDataSetById(FileInfoOpt fileInfoOpt, String topUnit, String fileId, boolean throwException){
        try{
            JSONObject fileInfo = fileInfoOpt.loadFileContent(topUnit, fileId);
            if(fileInfo == null){
                if(throwException) {
                    throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, I18nAdaptorSupport.getMessage("adaptor.604.file_object_not_found"));
                } else{
                    return null;
                }
            }
            FileDataSet fileDataSet = new FileDataSet();
            fileDataSet.setFileInfo(fileInfo);
            return fileDataSet;
        } catch (Exception e) {
            if(throwException) {
                throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, I18nAdaptorSupport.getMessage("adaptor.604.file_object_not_found"));
            } else{
                return null;
            }
        }
    }

    public static FileDataSet fetchFileDataSet(JSONTransformDataSupport varTrains, FileInfoOpt fileInfoOpt, Object obj, boolean throwException){
        String topUnit = StringBaseOpt.castObjectToString(varTrains.getVarValue("__topUnit"));
        if(obj instanceof JSONObject jsonObject){
            if(jsonObject.containsKey("__type__") && "fileId".equals(jsonObject.getString("__type__"))){
                String variable = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                String fileId = StringBaseOpt.castObjectToString(JSONTransformer.transformer(variable, varTrains),
                        variable);
                return fetchFileDataSetById(fileInfoOpt, topUnit, fileId, throwException);
            }
            if (jsonObject.containsKey(ConstantValue.FILE_CONTENT) && jsonObject.containsKey(ConstantValue.FILE_NAME)) {
                return FileDataSet.mapDataToFile(jsonObject);
            }
            if(jsonObject.containsKey("fileId")) {
                String fileId = StringBaseOpt.castObjectToString(jsonObject.get("fileId"));
                return fetchFileDataSetById(fileInfoOpt, topUnit, fileId, throwException);
            }
        }
        if(obj instanceof String fileId){
            return fetchFileDataSetById(fileInfoOpt, topUnit, fileId, throwException);
        }
        return null;
    }

    /**
     *  param8: {
     *     "__type__": "fileId",
     *     "value": "fileId: template"
     *  },
     *  param9: {
     *     "__type__": "variable",
     *     "value": "变量表达式，通常指向一个数据集"
     *  }
     * 获取文件参数
     * @param varTrains 变量转换器
     * @param fileInfoOpt 文件操作对象，用于根据文件Id获取文件信息
     * @param paramName 参数名
     * @return 文件值
     */
    public FileDataSet getFileParam(JSONTransformDataSupport varTrains, FileInfoOpt fileInfoOpt, String paramName) {
        Object obj = this.getParam(varTrains, paramName);
        return fetchFileDataSet(varTrains, fileInfoOpt, obj, true);
    }

    /**
     * 获取文件列表参数，这个是一个特殊的处理，用于ZipUnzipOperation， 添加水印等组件
     * @param varTrains 变量转换器
     * @param fileInfoOpt 文件操作对象，用于根据文件Id获取文件信息
     * @param paramName 参数名
     * @return 文件列表
     */
    public List<FileDataSet> getFileListParam(JSONTransformDataSupport varTrains, FileInfoOpt fileInfoOpt, String paramName) {
        JSONArray objs = getArrayParam(varTrains, paramName);
        List<FileDataSet> files = new ArrayList<>();
        for(Object obj : objs) {
            FileDataSet fileDataSet = fetchFileDataSet(varTrains, fileInfoOpt, obj, false);
            if(fileDataSet!=null){
                files.add(fileDataSet);
            }
        }
        return files;
    }

    /**
     * dest1 : "变量表达式. 通常指向一个数据集"
     * dest2 : {
     *     "__type__": "rightValue",
     *     "value": "变量表达式. 通常指向一个数据集"
     * }
     * 获取赋值参数，作为赋值目标
     * @param varTrains 变量转换器
     * @param paramName 参数名
     * @return 用于赋值的变量
     */
    public LeftRightPair<String, Object> getRightValue(JSONTransformDataSupport varTrains, String paramName) {
        Object obj = callParams.get(paramName);
        if(obj instanceof String str){
            if(StringUtils.isNotBlank(str)) {
                if(str.startsWith("__")){ // 调用栈中的数据集不能作为赋值对象
                    throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT, I18nAdaptorSupport.getMessage("adaptor.611.param_cannot_be_assigned", str));
                }
                return LeftRightPair.of(str, varTrains.getVarValue(str));
            }
        } else if(obj instanceof JSONObject jsonObject){
            if(jsonObject.containsKey("__type__")){
                String type = jsonObject.getString("__type__");
                if("rightValue".equals(type)){
                    String str = jsonObject.getString("value");
                    if(StringUtils.isNotBlank(str)) {
                        if(str.startsWith("__")){ // 调用栈中的数据集不能作为赋值对象
                            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT, I18nAdaptorSupport.getMessage("adaptor.611.param_cannot_be_assigned", str));
                        }
                        return LeftRightPair.of(str, varTrains.getVarValue(str));
                    }
                }
            }
        }
        throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT, I18nAdaptorSupport.getMessage("adaptor.611.param_not_valid_assignment", paramName));
    }
}
