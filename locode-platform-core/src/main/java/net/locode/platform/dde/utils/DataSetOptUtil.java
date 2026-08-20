package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.search.utils.TikaTextExtractor;
import com.centit.support.algorithm.*;
import com.centit.support.compiler.ExtendFunc;
import com.centit.support.file.FileIOOpt;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptRedactionPolicy;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.InputStream;
import java.lang.reflect.Array;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * @author codefan@sina.com
 */
public final class DataSetOptUtil {

    private DataSetOptUtil() {
        throw new IllegalAccessError("Utility class");
    }

    protected static final Logger logger = LoggerFactory.getLogger(DataSetOptUtil.class);
    public static final String DATA_SET_TYPE_TABLE = "T";
    public static final boolean SORT_NULL_AS_LAST = false;
    public static final boolean SORT_NULL_AS_FIRST = true;
    /**
     * 调试字符串最大长度（10KB）
     */
    private static final int DEBUG_STRING_MAX_SIZE = 10 * 1024;
    /**
     * 调试字符串采样大小（6KB）
     */
    /** DEBUG 序列化前最多遍历的集合元素数，避免先序列化完整大列表。 */
    private static final int DEBUG_SAMPLE_ITEMS = 64;
    private static final int DEBUG_SAMPLE_DEPTH = 4;
    private static final int DEBUG_SAMPLE_STRING_SIZE = 512;

    public static final Map<String, ExtendFunc> extendFuncs = new ConcurrentHashMap<>();

    static {
        //deprecated,用random('str','uuid')实现
        extendFuncs.put("uuid", (trans, a) -> UuidOpt.getUuidAsString32());
        // 通用、无副作用的稳定摘要函数。调用方负责先按协议排序对象字段和数组；
        // 非字符串对象使用 Fastjson 的 key 排序，保证同一 canonical 数据集重跑得到相同 SHA-256。
        extendFuncs.put("sha256", (trans, a) -> {
            if (a == null || a.length == 0 || a[0] == null) {
                return null;
            }
            Object value = a[0];
            String text = value instanceof String string
                ? string : JSON.toJSONString(value, JSONWriter.Feature.SortMapEntriesByKeys);
            try {
                byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(text.getBytes(StandardCharsets.UTF_8));
                return java.util.HexFormat.of().formatHex(digest);
            } catch (NoSuchAlgorithmException e) {
                throw new IllegalStateException("SHA-256 不可用", e);
            }
        });
        extendFuncs.put("dict", (trans, a)-> {
            if (a == null || a.length <2) return null;
            String topUnit = StringBaseOpt.castObjectToString(trans.getVarValue("__topUnit"));
            String lang = StringBaseOpt.castObjectToString(trans.getVarValue(ConstValueRepo.REQUEST_LOCAL_LANG),"zh_CN");
            //WebOptUtils.getCurrentLang(RequestThreadLocal.getLocalThreadWrapperRequest());
            String regex = ",";
            String strData = StringBaseOpt.objectToString(a[1]);
            if(StringUtils.isBlank(strData))
                return null;
            String[] strings = strData.split(regex);
            StringBuilder stringBuilder = new StringBuilder();
            String dictField = "auto";
            if(a.length > 2 ) {
                dictField = StringBaseOpt.castObjectToString(a[2]);
                if(StringUtils.isBlank(dictField)){
                    dictField = "auto";
                }
            }
            boolean keepNull = false;
            if(a.length > 3 ) {
                keepNull = BooleanBaseOpt.castObjectToBoolean(a[3], false);
            }
            DataDictionary dataPiece;
            for (String tempStr : strings) {
                String str = tempStr.trim();
                String value = null;
                switch (dictField){
                    case "dataStatus":
                        dataPiece = CodeRepositoryUtil.getDataPiece(topUnit, StringBaseOpt.castObjectToString(a[0]), str);
                        if(dataPiece!=null) value = dataPiece.getDataStatus();
                        break;
                    case "extraCode":
                        dataPiece = CodeRepositoryUtil.getDataPiece(topUnit, StringBaseOpt.castObjectToString(a[0]), str);
                        if(dataPiece!=null) value = dataPiece.getExtraCode();
                        break;
                    case "parentCode":
                        dataPiece = CodeRepositoryUtil.getDataPiece(topUnit, StringBaseOpt.castObjectToString(a[0]), str);
                        if(dataPiece!=null) value = dataPiece.getParentCode();
                        break;
                    case "dataOrder":
                        dataPiece = CodeRepositoryUtil.getDataPiece(topUnit, StringBaseOpt.castObjectToString(a[0]), str);
                        if(dataPiece!=null) value = StringBaseOpt.castObjectToString(dataPiece.getDataOrder(),"0");
                        break;
                    case "dataDesc":
                        dataPiece = CodeRepositoryUtil.getDataPiece(topUnit, StringBaseOpt.castObjectToString(a[0]), str);
                        if(dataPiece!=null) value = dataPiece.getDataDesc();
                        break;
                    case "code":
                    case "dataCode":
                        value = CodeRepositoryUtil.getCode(topUnit, StringBaseOpt.castObjectToString(a[0]), str, lang, null);
                        break;
                    case "auto":
                        value = CodeRepositoryUtil.getValue(topUnit, StringBaseOpt.castObjectToString(a[0]), str, lang, null);
                        if(value == null)
                            value = CodeRepositoryUtil.getCode(topUnit, StringBaseOpt.castObjectToString(a[0]), str, lang, null);
                        break;
                    case "value":
                    case "dataValue":
                    case "localDataValue":
                    default:
                        value = CodeRepositoryUtil.getValue(topUnit, StringBaseOpt.castObjectToString(a[0]), str, lang,null);
                        break;
                }
                if(value == null && !keepNull) {
                    value = str;
                }
                if(StringUtils.isNotBlank(value)) {
                    if (!stringBuilder.isEmpty()) {
                        stringBuilder.append(regex);
                    }
                    stringBuilder.append(value);
                }
            }
            if (!stringBuilder.isEmpty()) {
                return stringBuilder.toString();
            }
            return null;
        });

        extendFuncs.put("dictTrans", (trans, a)-> {
            String topUnit = StringBaseOpt.castObjectToString(trans.getVarValue("__topUnit"));
            String lang = StringBaseOpt.castObjectToString(trans.getVarValue(ConstValueRepo.REQUEST_LOCAL_LANG),"zh_CN");
            if (a != null && a.length > 1) {
                return CodeRepositoryUtil.transExpression(topUnit,
                    StringBaseOpt.castObjectToString(a[0]), StringBaseOpt.castObjectToString(a[1]), lang);
            } else {
                return null;
            }
        });
        //deprecated,字符串用 strlen 不是字符串用 count
        extendFuncs.put("size", (trans, a)-> {
            if (a == null || a.length < 1)
                return 0;
            Object o = a[0];
            if (o instanceof Collection<?> collection) {
                return collection.size();
            }
            if (o instanceof Map<?, ?> map) {
                return map.size();
            }
            if (o instanceof Object[] objs) {
                return objs.length;
            }
            return o==null? 0 : 1;
        });
        extendFuncs.put("fileToText", (trans, a)-> {
            if (a == null || a.length < 1)
                return null;
            Object file = a[0];
            try {
                InputStream fileInputStream;
                if (file instanceof Map<?,?> fileMap){
                    fileInputStream = FileIOOpt.castObjectToInputStream(fileMap.get(ConstantValue.FILE_CONTENT));
                }else {
                    fileInputStream = FileIOOpt.castObjectToInputStream(file);
                }
                if(fileInputStream==null){
                    return null;
                }
                try (fileInputStream) {
                    return TikaTextExtractor.extractInputStreamText(fileInputStream);
                }
            } catch (Exception e) {
                logger.error("扩展函数fileToText中文件转换失败："+e.getMessage(), e);
                return null;
            }
        });
    }

    public static int fetchDataSize(Object data){
        if (data == null) {
            return 0;
        }
        if (data instanceof Collection<?> collection) {
            return collection.size();
        }

        Class<?> clazz = data.getClass();
        if (clazz.isArray() && !(data instanceof byte[])
                && !(data instanceof char[])) {
            return Array.getLength(data);
        }
        return 1;
    }

    public static List<Map<String, Object>> objectToDataList(Object objData) {
        if (objData == null) {
            return Collections.emptyList();
        }
        if (objData instanceof List<?> objects) {
            if (objects.isEmpty()) {
                //noinspection unchecked
                return (List<Map<String, Object>>) objects;
            }
            //只检查第一个，应该检查多个
            Object firstRow = objects.get(0);
            if (firstRow instanceof Map) {
                //noinspection unchecked
                return (List<Map<String, Object>>) objects;
            } /*else {
                List<Map<String, Object>> objList = new ArrayList<>(objects.size());
                for(Object obj : objects) {
                    objList.add(CollectionsOpt.objectToMap(obj));
                }
                return objList;
            }*/
        }

        if (objData instanceof Collection<?> objects) {
            List<Map<String, Object>> objList = new ArrayList<>(objects.size());
            for (Object obj : objects) {
                objList.add(CollectionsOpt.objectToMap(obj));
            }
            return objList;
        }

        Class<?> clazz = objData.getClass();
        if (clazz.isArray() && !(objData instanceof byte[])
                && !(objData instanceof char[])) {
            int len = Array.getLength(objData);
            if (len > 0) {
                List<Map<String, Object>> objList = new ArrayList<>(len);
                for (int i = 0; i < len; i++) {
                    objList.add(CollectionsOpt.objectToMap(Array.get(objData, i)));
                }
                return objList;
            }
            return Collections.emptyList();
        }

        return List.of(CollectionsOpt.objectToMap(objData));
    }

    public static String getDataSetType(Object data) {
        if (data == null) {
            return "E"; //empty
        }
        if (data instanceof Collection) {
            //Collection<?> objects = ((Collection<?>)data);
            return DATA_SET_TYPE_TABLE; //二维表 T(table)
        }
        if (data instanceof Map) {
            return "R"; // 单个数据记录 R(row)
        }

        Class<?> clazz = data.getClass();
        if (clazz.isArray() && !(data instanceof byte[])
                && !(data instanceof char[])) {
            return DATA_SET_TYPE_TABLE;
        }
        return "S"; //标量数据 S(scalar)
    }

    public static Map<String, Object> fetchFirstRow(Object data) {
        if (data == null) {
            return null;
        }
        if (data instanceof Collection<?> objects) {
            if (objects.isEmpty()) {
                return null;
            }
            return CollectionsOpt.objectToMap(objects.iterator().next());
        }
        Class<?> clazz = data.getClass();
        if (clazz.isArray() && !(data instanceof byte[])
                && !(data instanceof char[])) {
            int len = Array.getLength(data);
            if (len > 0) {
                return CollectionsOpt.objectToMap(Array.get(data, 0));
            }
            return null;
        }
        return CollectionsOpt.objectToMap(data);
    }

    public static String toDebugString(Object data){
        return toDebugString(data, new DataOptRedactionPolicy());
    }

    public static String toDebugString(Object data, DataOptRedactionPolicy redactionPolicy){
        Object sampled = sampleForDebug(data, 0);
        String jsonStr = SensitiveDataRedactor.toSafeJson(sampled, redactionPolicy);
        return jsonStr.length() <= DEBUG_STRING_MAX_SIZE
            ? jsonStr : "DataSet content is to large";
    }

    /** 生成 DDE 启动节点的有界、脱敏调试内容。 */
    public static String contextToDebugString(DataOptContext context) {
        if (context == null || context.getCallStackData() == null) {
            return "{}";
        }
        Map<String, Object> callStackData = context.getCallStackData();
        JSONObject debugData = new JSONObject();
        Object moduleParams = callStackData.get(ConstantValue.MODULE_CALL_TAG);
        if (moduleParams != null) {
            debugData.put(ConstantValue.MODULE_CALL_TAG, moduleParams);
        } else {
            for (String key : List.of(ConstantValue.REQUEST_PARAMS_TAG,
                    ConstantValue.REQUEST_HEADERS_TAG, ConstantValue.REQUEST_URL_PARAMS_TAG)) {
                if (callStackData.containsKey(key)) {
                    debugData.put(key, callStackData.get(key));
                }
            }
            // 文件上传内容不进入普通调试日志。
            if (!callStackData.containsKey(ConstantValue.REQUEST_FILE_TAG)) {
                debugData.put(ConstantValue.REQUEST_BODY_TAG,
                    callStackData.get(ConstantValue.REQUEST_BODY_TAG));
            }
            UserInfo userDetails = context.getCurrentUser();
            if (userDetails != null) {
                debugData.put(ConstantValue.SESSION_DATA_TAG,
                    userDetails.getUserName() + "(" + userDetails.getUserCode() + ")");
            }
        }
        return toDebugString(debugData, context.getRedactionPolicy());
    }

    private static Object sampleForDebug(Object value, int depth) {
        if (value == null) {
            return null;
        }
        if (value instanceof FileDataSet) {
            return "[file data omitted]";
        }
        if (value instanceof byte[] || value instanceof char[]) {
            return "[binary data omitted]";
        }
        if (value instanceof CharSequence sequence) {
            String text = sequence.toString();
            return text.length() <= DEBUG_SAMPLE_STRING_SIZE
                ? text : text.substring(0, DEBUG_SAMPLE_STRING_SIZE) + "...";
        }
        if (depth >= DEBUG_SAMPLE_DEPTH) {
            return "[nested data omitted]";
        }
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sampled = new LinkedHashMap<>();
            int count = 0;
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (count++ >= DEBUG_SAMPLE_ITEMS) {
                    sampled.put("__debug_truncated__", true);
                    break;
                }
                sampled.put(String.valueOf(entry.getKey()),
                    sampleForDebug(entry.getValue(), depth + 1));
            }
            return sampled;
        }
        if (value instanceof Collection<?> collection) {
            List<Object> sampled = new ArrayList<>(Math.min(collection.size(), DEBUG_SAMPLE_ITEMS));
            int count = 0;
            for (Object item : collection) {
                if (count++ >= DEBUG_SAMPLE_ITEMS) {
                    sampled.add("[debug items truncated]");
                    break;
                }
                sampled.add(sampleForDebug(item, depth + 1));
            }
            return sampled;
        }
        if (value.getClass().isArray()) {
            int length = Array.getLength(value);
            List<Object> sampled = new ArrayList<>(Math.min(length, DEBUG_SAMPLE_ITEMS));
            int limit = Math.min(length, DEBUG_SAMPLE_ITEMS);
            for (int i = 0; i < limit; i++) {
                sampled.add(sampleForDebug(Array.get(value, i), depth + 1));
            }
            if (length > limit) {
                sampled.add("[debug items truncated]");
            }
            return sampled;
        }
        return value;
    }

    public static int compareTwoRow(Map<String, Object> data1, Map<String, Object> data2, List<String> fields, boolean nullAsFirst) {
        if ((data1 == null && data2 == null) || (fields == null)) {
            return 0;
        }

        if (data1 == null) {
            return nullAsFirst? -1 : 1;
        }

        if (data2 == null) {
            return nullAsFirst? 1 : -1;
        }
        /*
        if (isChinese((String)data1.get(dataField))&&isChinese((String) data2.get(dataField))){
            char c1 = ((String) data1.get(dataField)).charAt(0);
            char c2 = ((String) data2.get(dataField)).charAt(0);
            cr =concatPinyinStringArray(PinyinHelper.toHanyuPinyinStringArray(c1)).compareTo(concatPinyinStringArray(PinyinHelper.toHanyuPinyinStringArray(c2)));
        }*/
        for (String field : fields) {
            if (field.endsWith(" desc")) {
                String dataField = field.substring(0, field.length() - 5).trim();
                int cr = GeneralAlgorithm.compareTwoObject(data1.get(dataField), data2.get(dataField), !nullAsFirst);
                if (cr != 0) {
                    return -cr;
                }
            } else {
                // String dataField = field.endsWith(" asc") ?field.substring(0, field.length() - 4).trim() : field;
                int cr = GeneralAlgorithm.compareTwoObject(data1.get(field), data2.get(field), nullAsFirst);
                if (cr != 0) {
                    return cr;
                }
            }
        }
        return 0;
    }

    public static void splitMainAndSlave(Collection<Map.Entry<String, String>> primaryFields, List<String> mainFields, List<String> slaveFields) {
        for (Map.Entry<String, String> field : primaryFields) {
            mainFields.add(field.getKey());
            slaveFields.add(field.getValue());
        }
    }

    public static int compareTwoRowWithMap(Map<String, Object> data1, Map<String, Object> data2, Collection<Map.Entry<String, String>> fields, boolean nullAsFirst) {
        if (data1 == null && data2 == null) {
            return 0;
        } else if (fields == null) {
            return 0;
        }

        if (data1 == null) {
            return -1;
        }

        if (data2 == null) {
            return 1;
        }

        for (Map.Entry<String, String> field : fields) {
            int cr = GeneralAlgorithm.compareTwoObject(
                    data1.get(field.getKey()), data2.get(field.getValue()), nullAsFirst);
            if (cr != 0) {
                return cr;
            }
        }
        return 0;
    }

    public static void sortByFields(List<Map<String, Object>> data, List<String> fields, boolean nullAsFirst) {
        data.sort((o1, o2) -> compareTwoRow(o1, o2, fields, nullAsFirst));
    }

}
