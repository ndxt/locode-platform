package net.locode.platform.dde.utils;

import com.centit.search.utils.TikaTextExtractor;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.compiler.ExtendFunc;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.file.FileIOOpt;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.dicitionary.CodeRepositoryUtil;
import net.locode.platform.resource.po.DataDictionary;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;

/**
 * @author codefan@sina.com
 */
public abstract class DataSetOptUtil {
    protected static final Logger logger = LoggerFactory.getLogger(DataSetOptUtil.class);
    public static final boolean SORT_NULL_AS_LAST = false;
    public static final boolean SORT_NULL_AS_FIRST = true;
    public static final Map<String, ExtendFunc> extendFuncs = new HashMap<>();

    static {
        //deprecated,用random('str','uuid')实现
        extendFuncs.put("uuid", (trans, a) -> UuidOpt.getUuidAsString32());
        extendFuncs.put("dict", (trans, a)-> {
            if (a == null || a.length <2) return null;
            String topUnit = StringBaseOpt.castObjectToString(trans.getVarValue("topUnit"));
            String lang = "zh_CN"; //WebOptUtils.getCurrentLang(RequestThreadLocal.getLocalThreadWrapperRequest());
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
                    case "dataTag":
                        dataPiece = CodeRepositoryUtil.getDataPiece(StringBaseOpt.castObjectToString(a[0]), str, topUnit);
                        if(dataPiece!=null) value = dataPiece.getDataTag();
                        break;

                    case "extraCode":
                        dataPiece = CodeRepositoryUtil.getDataPiece(StringBaseOpt.castObjectToString(a[0]), str, topUnit);
                        if(dataPiece!=null) value = dataPiece.getExtraCode();
                        break;

                    case "parentCode":
                        dataPiece = CodeRepositoryUtil.getDataPiece(StringBaseOpt.castObjectToString(a[0]), str, topUnit);
                        if(dataPiece!=null) value = dataPiece.getParentCode();
                        break;

                    case "dataDesc":
                        dataPiece = CodeRepositoryUtil.getDataPiece(StringBaseOpt.castObjectToString(a[0]), str, topUnit);
                        if(dataPiece!=null) value = dataPiece.getDataDesc();
                        break;

                    case "code":
                    case "dataCode":
                        value = CodeRepositoryUtil.getCode(StringBaseOpt.castObjectToString(a[0]), str, topUnit, lang, null);
                        break;

                    case "auto":
                        value = CodeRepositoryUtil.getValue(StringBaseOpt.castObjectToString(a[0]), str, topUnit, lang, null);
                        if(value == null)
                            value = CodeRepositoryUtil.getCode(StringBaseOpt.castObjectToString(a[0]), str, topUnit, lang, null);
                        break;

                    case "value":
                    case "dataValue":
                    case "localDataValue":
                    default:
                        value = CodeRepositoryUtil.getValue(StringBaseOpt.castObjectToString(a[0]), str, topUnit, lang,null);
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
            if (a != null && a.length > 1) {
                return CodeRepositoryUtil.transExpression(
                    StringBaseOpt.castObjectToString(a[0]),
                    StringBaseOpt.castObjectToString(a[1]));
            } else {
                return null;
            }
        });
        //deprecated,字符串用 strlen 不是字符串用 count
        extendFuncs.put("size", (trans, a)-> {
            if (a == null || a.length < 1)
                return 0;
            Object o = a[0];
            if (o instanceof Collection) {
                return ((Collection<?>) o).size();
            }
            if (o instanceof Map) {
                return ((Map<?, ?>) o).size();
            }
            if (o instanceof Object[]) {
                Object[] objs = (Object[]) o;
                return objs.length;
            }
            return o==null? 0 : 1;
        });
        extendFuncs.put("fileToText", (trans, a)-> {
            if (a == null || a.length < 1)
                return null;
            Object file = a[0];
            try {
                return TikaTextExtractor.extractInputStreamText(FileIOOpt.castObjectToInputStream(file));
            } catch (Exception e) {
                logger.error("扩展函数fileToText中文件转换失败："+e.getMessage(), e);
                return null;
            }
        });
    }

    public static Map<String, Object> mapDataRow(BizModelJSONTransform varTrans, Map<String, Object> inRow, int rowInd, int rowCount,
                                          Collection<Map.Entry<String, String>> formulaMap) {
        if (formulaMap == null) {
            return inRow;
        }
        VariableFormula formula = new VariableFormula();
        formula.setExtendFuncMap(DataSetOptUtil.extendFuncs);
        formula.setTrans(new DataRowVariableTranslate(varTrans, inRow, rowInd, rowCount));
        Map<String, Object> newRow = new HashMap<>(formulaMap.size());
        for (Map.Entry<String, String> ent : formulaMap) {
            formula.setFormula(ent.getValue());
            newRow.put(ent.getKey(), formula.calcFormula());
        }
        return newRow;
    }
}
