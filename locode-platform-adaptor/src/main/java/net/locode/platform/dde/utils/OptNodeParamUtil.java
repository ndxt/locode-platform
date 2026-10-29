package net.locode.platform.dde.utils;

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
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.I18nAdaptorSupport;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.ImmutableTriple;

import java.awt.*;
import java.util.*;
import java.util.List;

public class OptNodeParamUtil {

    private OptNodeParamUtil() {}

    /** Identifies wrappers evaluated by fetchValue, without interpreting their payload. */
    public static boolean isRuntimeParameter(Object value) {
        return switch (parameterType(value)) {
            case "template", "variable", "variable-template", "json-string-template" -> true;
            default -> false;
        };
    }

    /**
     * These wrappers replace their native JSON structure at runtime. Reference discovery must keep
     * the original payload and path rather than decode or unwrap its value.
     */
    public static boolean isOpaqueParameter(Object value) {
        return isRuntimeParameter(value) || switch (parameterType(value)) {
            case "json-string", "list-as-map" -> true;
            default -> false;
        };
    }

    /**
     * Conservative reference discovery only: template markers make an identity uncertain, even
     * when its expression is empty or malformed. This does not validate or execute an expression.
     */
    public static boolean isStaticReference(Object value) {
        if (!(value instanceof String text) || StringUtils.isBlank(text)) return false;
        char first = text.charAt(0);
        return first != '=' && first != '#' && first != '@'
                && text.indexOf('{') < 0 && text.indexOf('}') < 0;
    }

    private static String parameterType(Object value) {
        return value instanceof JSONObject parameter && parameter.get("__type__") instanceof String type
                ? type : "";
    }

    private static Object fetchValue(JSONTransformDataSupport varTrains, Object value) {
        if (value instanceof JSONObject jsonObject) {
            String type = jsonObject.getString("__type__");
            if (StringUtils.isBlank(type)) {
                type = "raw";
            }
            return switch (type) {
                case "template" -> {
                    Object expression = jsonObject.get("value");
                    yield JSONTransformer.transformer(expression, varTrains);
                }
                case "variable" -> {
                    String variable = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    yield varTrains.attainExpressionValue(variable);
                }
                case "variable-template" -> {
                    String variable = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    yield JSONTransformer.transformer(varTrains.attainExpressionValue(variable), varTrains);
                }
                case "json-string" -> {
                    String jsonString = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    yield JSON.parse(jsonString);
                }
                case "json-string-template" -> {
                    String jsonString = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    yield JSONTransformer.transformer(JSON.parse(jsonString), varTrains);
                }
                case "list-as-map" -> {
                    JSONArray listAsMapArray = jsonObject.getJSONArray("value");
                    JSONObject resultMap = new JSONObject();
                    if (listAsMapArray != null) {
                        for (int i = 0; i < listAsMapArray.size(); i++) {
                            JSONObject item = listAsMapArray.getJSONObject(i);
                            String key = item.getString("key");
                            if (StringUtils.isNotBlank(key)) {
                                Object expressionValue = item.get("template");
                                if (expressionValue != null) {
                                    resultMap.put(key, JSONTransformer.transformer(expressionValue, varTrains));
                                } else {
                                    resultMap.put(key, fetchValue(varTrains, item.get("value")));
                                }
                            }
                        }
                    }
                    yield resultMap;
                }
                case "fileId" -> jsonObject;
                default -> {
                    JSONObject valueJson = new JSONObject();
                    for (Map.Entry<String, Object> entry : jsonObject.entrySet()) {
                        valueJson.put(entry.getKey(), fetchValue(varTrains, entry.getValue()));
                    }
                    yield valueJson;
                }
            };
        }

        if (value instanceof JSONArray jsonArray) {
            JSONArray valueArray = new JSONArray();
            for (Object o : jsonArray) {
                valueArray.add(fetchValue(varTrains, o));
            }
            return valueArray;
        }
        return value;
    }

    public static Object getParam(OptNode node, JSONTransformDataSupport varTrains, String paramName) {
        return fetchValue(varTrains, node.getCallParams().get(paramName));
    }

    public static String getStringParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, String defaultValue) {
        return StringBaseOpt.castObjectToString(getParam(node, varTrains, paramName), defaultValue);
    }

    public static Number getNumberParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, Number defaultValue) {
        Number num = NumberBaseOpt.castObjectToNumber(getParam(node, varTrains, paramName));
        return num == null ? defaultValue : num;
    }

    public static int getIntParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, int defaultValue) {
        return NumberBaseOpt.castObjectToInteger(getParam(node, varTrains, paramName), defaultValue);
    }

    public static long getLongParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, long defaultValue) {
        return NumberBaseOpt.castObjectToLong(getParam(node, varTrains, paramName), defaultValue);
    }

    public static double getDoubleParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, double defaultValue) {
        return NumberBaseOpt.castObjectToDouble(getParam(node, varTrains, paramName), defaultValue);
    }

    public static float getFloatParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, float defaultValue) {
        return NumberBaseOpt.castObjectToFloat(getParam(node, varTrains, paramName), defaultValue);
    }

    public static Date getDateParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, Date defaultValue) {
        Date date = DatetimeOpt.castObjectToDate(getParam(node, varTrains, paramName));
        return date == null ? defaultValue : date;
    }

    public static Boolean getBooleanParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, Boolean defaultValue) {
        return BooleanBaseOpt.castObjectToBoolean(getParam(node, varTrains, paramName), defaultValue);
    }

    public static Color getColorParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, Color defaultValue) {
        return ImageOpt.castObjectToColor(getParam(node, varTrains, paramName), defaultValue);
    }

    public static Map<String, Object> getMapParam(OptNode node, JSONTransformDataSupport varTrains, String paramName) {
        Object obj = getParam(node, varTrains, paramName);
        if (obj == null) return null;
        if (obj instanceof JSONObject jsonObject) {
            return jsonObject;
        }
        if (obj instanceof Collection<?> collection && collection.isEmpty()) {
            return new HashMap<>();
        }
        return CollectionsOpt.objectToMap(obj);
    }

    public static JSONObject getJsonObjectParam(OptNode node, JSONTransformDataSupport varTrains, String paramName) {
        Object obj = getParam(node, varTrains, paramName);
        if (obj == null) return null;
        if (obj instanceof JSONObject jsonObject) {
            return jsonObject;
        }
        return JSONObject.from(CollectionsOpt.objectToMap(obj));
    }

    public static List<String> getStringListParam(OptNode node, JSONTransformDataSupport varTrains, String paramName) {
        Object obj = getParam(node, varTrains, paramName);
        if (obj == null) {
            return null;
        }
        List<String> list = new ArrayList<>();
        if (obj instanceof JSONArray jsonArray) {
            for (Object o : jsonArray) {
                list.add(StringBaseOpt.castObjectToString(o));
            }
        } else if (obj instanceof Collection<?> arr) {
            for (Object o : arr) {
                list.add(StringBaseOpt.castObjectToString(o));
            }
        } else {
            list.add(StringBaseOpt.castObjectToString(obj));
        }
        return list;
    }

    public static JSONArray getArrayParam(OptNode node, JSONTransformDataSupport varTrains, String paramName) {
        Object obj = getParam(node, varTrains, paramName);
        if (obj instanceof JSONArray jsonArray) {
            return jsonArray;
        }
        if (obj instanceof Collection<?> arr) {
            return new JSONArray(arr);
        }
        if (obj != null) {
            return new JSONArray(obj);
        }
        return null;
    }

    public static Map<String, String> getStringMapParam(OptNode node, JSONTransformDataSupport varTrains, String paramName) {
        Map<String, Object> obj = getMapParam(node, varTrains, paramName);
        if (obj == null) {
            return null;
        }
        return CollectionsOpt.objectMapToStringMap(obj);
    }

    public static DateTimeSpan getDateTimeSpanParam(OptNode node, JSONTransformDataSupport varTrains, String paramName, DateTimeSpan defaultValue) {
        Object obj = getParam(node, varTrains, paramName);
        if (obj == null) return defaultValue;
        return new DateTimeSpan(StringBaseOpt.castObjectToString(obj));
    }

    private static FileDataSet fetchFileDataSetById(FileManager fileManager, String topUnit, String fileId, boolean throwException) {
        try {
            JSONObject fileInfo = fileManager.loadFileContent(topUnit, fileId);
            if (fileInfo == null) {
                if (throwException) {
                    throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, I18nAdaptorSupport.getMessage("adaptor.604.file_object_not_found"));
                } else {
                    return null;
                }
            }
            FileDataSet fileDataSet = new FileDataSet();
            fileDataSet.setFileInfo(fileInfo);
            return fileDataSet;
        } catch (Exception e) {
            if (throwException) {
                throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, I18nAdaptorSupport.getMessage("adaptor.604.file_object_not_found"));
            } else {
                return null;
            }
        }
    }

    public static ImmutableTriple<String, List<String>, String> splitFilePath(String defaultLibraryId,  String filePath) {
        String libraryId = defaultLibraryId;
        int libraryIdIndex = filePath.indexOf(':');
        if(libraryIdIndex>0){
            libraryId = filePath.substring(0, libraryIdIndex);
            filePath = filePath.substring(libraryIdIndex+1);
        }
        String[] pathPieces = filePath.split("/");
        int n = pathPieces.length;
        return new ImmutableTriple<>(libraryId, Arrays.asList(pathPieces).subList(0, n - 1), pathPieces[n - 1]);
    }

    private static FileDataSet fetchFileDataSetByPath(FileManager fileManager,
                                                       String defaultLibraryId, String filePath, boolean throwException) {
        try {
            ImmutableTriple<String, List<String>, String> t = splitFilePath(defaultLibraryId, filePath);
            FileInfo fileInfo = fileManager.getLastVersionFileByPath(t.getLeft() ,
                    t.getMiddle(), t.getRight());
            if (fileInfo == null) {
                if (throwException) {
                    throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, I18nAdaptorSupport.getMessage("adaptor.604.file_object_not_found"));
                } else {
                    return null;
                }
            }
            FileDataSet fileDataSet = new FileDataSet();
            fileDataSet.setFileData(fileManager.loadFileStream(fileInfo.getFileMd5()));
            fileDataSet.setFileInfo(fileInfo);
            return fileDataSet;
        } catch (Exception e) {
            if (throwException) {
                throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, I18nAdaptorSupport.getMessage("adaptor.604.file_object_not_found"));
            } else {
                return null;
            }
        }
    }

    public static FileDataSet fetchFileDataSet(JSONTransformDataSupport varTrains, FileManager fileManager,
                                               String applicationId, Object obj, boolean throwException) {
        String topUnit = StringBaseOpt.castObjectToString(varTrains.getVarValue("__topUnit"));
        if (obj instanceof Map<?, ?> objectMap) {
            Map<String, Object> fileMap = CollectionsOpt.objectToMap(objectMap);
            if (fileMap.containsKey(ConstantValue.FILE_CONTENT) && fileMap.containsKey(ConstantValue.FILE_NAME)) {
                return FileDataSet.mapDataToFile(fileMap);
            }
        }
        if (obj instanceof JSONObject jsonObject) {
            if (jsonObject.containsKey("__type__")) {
                if ("fileId".equals(jsonObject.getString("__type__"))) {
                    String variable = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    String fileId = StringBaseOpt.castObjectToString(JSONTransformer.transformer(variable, varTrains), variable);
                    return fetchFileDataSetById(fileManager, topUnit, fileId, throwException);
                }
                if ("filePath".equals(jsonObject.getString("__type__"))) {
                    String variable = StringBaseOpt.castObjectToString(jsonObject.get("value"));
                    String filePath = StringBaseOpt.castObjectToString(JSONTransformer.transformer(variable, varTrains), variable);
                    return fetchFileDataSetByPath(fileManager, applicationId, filePath, throwException);
                }
            }
            if (jsonObject.containsKey(ConstantValue.FILE_CONTENT) && jsonObject.containsKey(ConstantValue.FILE_NAME)) {
                return FileDataSet.mapDataToFile(jsonObject);
            }
            if (jsonObject.containsKey("filePath")) {
                String filePath = StringBaseOpt.castObjectToString(jsonObject.get("filePath"));
                return fetchFileDataSetByPath(fileManager, applicationId, filePath, throwException);
            }
            if (jsonObject.containsKey("fileId")) {
                String fileId = StringBaseOpt.castObjectToString(jsonObject.get("fileId"));
                return fetchFileDataSetById(fileManager, topUnit, fileId, throwException);
            }
        }
        if (obj instanceof String fileId) {
            return fetchFileDataSetById(fileManager, topUnit, fileId, throwException);
        }
        return null;
    }

    public static FileDataSet getFileParam(OptNode node, JSONTransformDataSupport varTrains, FileManager fileManager,
                                           String applicationId, String paramName) {
        Object obj = getParam(node, varTrains, paramName);
        return fetchFileDataSet(varTrains, fileManager, applicationId,  obj, true);
    }

    public static List<FileDataSet> getFileListParam(OptNode node, JSONTransformDataSupport varTrains, FileManager fileManager,
                                                     String applicationId, String paramName) {
        JSONArray objs = getArrayParam(node, varTrains, paramName);
        if(objs==null) return null;
        List<FileDataSet> files = new ArrayList<>();
        for (Object obj : objs) {
            FileDataSet fileDataSet = fetchFileDataSet(varTrains, fileManager, applicationId,  obj, false);
            if (fileDataSet != null) {
                files.add(fileDataSet);
            }
        }
        return files;
    }

    public static LeftRightPair<String, Object> getLeftValue(OptNode node, JSONTransformDataSupport varTrains, String paramName) {
        Object obj = node.getCallParams().get(paramName);
        if (obj instanceof String str) {
            if (StringUtils.isNotBlank(str)) {
                if (str.startsWith(ConstantValue.DOUBLE_UNDERLINE)) {
                    throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT, I18nAdaptorSupport.getMessage("adaptor.611.param_cannot_be_assigned", str));
                }
                return LeftRightPair.of(str, varTrains.getVarValue(str));
            }
        } else if (obj instanceof JSONObject jsonObject) {
            if (jsonObject.containsKey("__type__")) {
                String type = jsonObject.getString("__type__");
                if ("leftValue".equals(type)) {
                    String str = jsonObject.getString("value");
                    if (StringUtils.isNotBlank(str)) {
                        if (str.startsWith(ConstantValue.DOUBLE_UNDERLINE)) {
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
