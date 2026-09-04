package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Triple;
import org.apache.commons.math3.stat.StatUtils;

import java.util.*;


public class StatisticOperation implements BizOperation {

    /**
     * type: stat
     * 统计数据
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * groupBy: [ "fieldName", "fieldName2", "fieldName3" ],
     * calcFields: [
     *   { "targetField": "fieldName",
     *     "statField" : "fieldName 被统计的字段名",
     *     "statType" : "count | countDistinct | min | max | mean | sum | sumSq | prod | sumLog | geometricMean | variance | gather | concat"
     *    }
     * ]
     * profile : true 或配置对象，显式启用字段质量剖析时可省略 calcFields；配置对象可含 fields、
     * maxRows、maxFields、sampleSize、maxDistinct、quantiles。输出仍是普通数据集，每字段包含
     * count/nullCount/blankCount/distinctCount/min/max/mean/quantiles/length/valueSample 等
     * 有界统计，并记录 algorithmVersion；超过采样、distinct 或输入行上限时不扩张内存。
     *}
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 统计结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        List<Triple<String, String, String>> calcFields = CollectionsOpt.mapCollectionToList(
                OptNodeParamUtil.getArrayParam(bizOptNode, varTrans,"calcFields"),
                (a) -> Triple.of(
                        ((JSONObject) a).getString("targetField"),
                        ((JSONObject) a).getString("statField"),
                ((JSONObject) a).getString("statType")), true);
        boolean profileConfigured = bizOptNode.getCallParams() != null
            && bizOptNode.getCallParams().containsKey("profile");
        Object profile = profileConfigured ? OptNodeParamUtil.getParam(bizOptNode, varTrans, "profile") : null;
        if((!profileConfigured || !isProfileEnabled(profile)) && (calcFields==null || calcFields.isEmpty())){
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                I18nSupport.getMessage("dde.614.calcfields_empty"));
        }
        List<String> groupBy = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "groupBy");

        Object data = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if(data!=null) {
            int inputCount = DataSetOptUtil.fetchDataSize(data);
            dataOptContext.recordCurrentInputCount(inputCount);
            dataOptContext.checkInputRows(inputCount);
            Object destDs = isProfileEnabled(profile)
                ? profileDataset(data, profile, dataOptContext)
                : statDataset(data, groupBy, calcFields);
            bizModel.putDataSet(bizOptNode.getId(), destDs);
            return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(destDs));
        }
        return BizOptUtil.createResponseSuccessData(0);
    }

    private static boolean isProfileEnabled(Object profile) {
        if (profile instanceof Boolean bool) return bool;
        if (profile instanceof Map<?, ?>) return true;
        return "true".equalsIgnoreCase(String.valueOf(profile));
    }

    /** Profile mode is deliberately a row dataset, leaving the legacy stat output untouched. */
    public static List<Map<String, Object>> profileDataset(Object inData, Object profile,
                                                            DataOptContext context) {
        List<Map<String, Object>> rows = DataSetOptUtil.objectToDataList(inData);
        Map<String, Object> options = profile instanceof Map<?, ?> raw
            ? (Map<String, Object>) raw : Collections.emptyMap();
        int maxRows = boundedInt(options.get("maxRows"), 100_000, 1, 1_000_000);
        int sampleSize = boundedInt(options.get("sampleSize"), 20, 0, 1000);
        int maxDistinct = boundedInt(options.get("maxDistinct"), 10_000, 1, 1_000_000);
        int maxFields = boundedInt(options.get("maxFields"), 100, 1, 1000);
        List<Double> quantiles = quantiles(options.get("quantiles"));
        Set<String> fieldSet = new LinkedHashSet<>();
        List<String> configuredFields = stringList(options.get("fields"));
        if (configuredFields != null && !configuredFields.isEmpty()) {
            fieldSet.addAll(configuredFields);
        } else {
            for (Map<String, Object> row : rows) fieldSet.addAll(row.keySet());
        }
        boolean fieldsTruncated = false;
        if (fieldSet.size() > maxFields) {
            fieldsTruncated = true;
            Set<String> bounded = new LinkedHashSet<>();
            int kept = 0;
            for (String f : fieldSet) {
                if (kept++ >= maxFields) break;
                bounded.add(f);
            }
            fieldSet = bounded;
        }
        List<Map<String, Object>> result = new ArrayList<>(fieldSet.size());
        int inspected = Math.min(rows.size(), maxRows);
        for (String field : fieldSet) {
            int count = 0;
            int nullCount = 0;
            int blankCount = 0;
            int lengthMin = Integer.MAX_VALUE;
            int lengthMax = 0;
            long lengthTotal = 0;
            Set<Object> distinct = new LinkedHashSet<>();
            List<Object> sample = new ArrayList<>(sampleSize);
            List<Double> numeric = new ArrayList<>();
            Object min = null;
            Object max = null;
            for (int i = 0; i < inspected; i++) {
                Object value = rows.get(i).get(field);
                if (value == null) {
                    nullCount++;
                    continue;
                }
                count++;
                if (value instanceof CharSequence chars) {
                    int length = chars.length();
                    lengthMin = Math.min(lengthMin, length);
                    lengthMax = Math.max(lengthMax, length);
                    lengthTotal += length;
                    if (StringUtils.isBlank(chars)) blankCount++;
                }
                if (distinct.size() < maxDistinct) distinct.add(value);
                if (sample.size() < sampleSize) sample.add(value);
                Double number = NumberBaseOpt.castObjectToDouble(value);
                if (number != null && !number.isNaN()) {
                    numeric.add(number);
                    min = min == null || number < ((Number) min).doubleValue() ? number : min;
                    max = max == null || number > ((Number) max).doubleValue() ? number : max;
                }
            }
            Map<String, Object> summary = new LinkedHashMap<>();
            summary.put("algorithmVersion", "stat-profile-v1");
            summary.put("fieldName", field);
            summary.put("count", count);
            summary.put("nullCount", nullCount);
            summary.put("blankCount", blankCount);
            summary.put("distinctCount", distinct.size());
            summary.put("distinctTruncated", count > maxDistinct && distinct.size() >= maxDistinct);
            summary.put("min", min);
            summary.put("max", max);
            summary.put("mean", numeric.isEmpty() ? null : StatUtils.mean(toArray(numeric)));
            Map<String, Object> quantileValues = new LinkedHashMap<>();
            if (!numeric.isEmpty()) {
                double[] values = toArray(numeric);
                for (Double quantile : quantiles) {
                    quantileValues.put(String.valueOf(quantile), StatUtils.percentile(values, quantile * 100d));
                }
            }
            summary.put("quantile", quantileValues);
            summary.put("lengthMin", lengthMin == Integer.MAX_VALUE ? 0 : lengthMin);
            summary.put("lengthMax", lengthMax);
            summary.put("lengthMean", count == 0 ? 0d : (double) lengthTotal / count);
            summary.put("valueSample", sample);
            result.add(summary);
        }
        context.recordCurrentTruncated(rows.size() > maxRows || fieldsTruncated);
        context.checkOutputForPublication(result, result.size());
        return result;
    }

    private static int boundedInt(Object value, int defaultValue, int min, int max) {
        int parsed = NumberBaseOpt.castObjectToInteger(value, defaultValue);
        return Math.max(min, Math.min(max, parsed));
    }

    private static List<Double> quantiles(Object value) {
        List<String> values = stringList(value);
        if (values == null || values.isEmpty()) return List.of(.25d, .5d, .75d, .95d);
        List<Double> result = new ArrayList<>();
        for (String item : values) {
            try {
                double q = Double.parseDouble(item);
                if (q >= 0d && q <= 1d) result.add(q);
            } catch (NumberFormatException ignored) {
                // Ignore malformed optional quantile values.
            }
        }
        return result.isEmpty() ? List.of(.5d) : result;
    }

    private static List<String> stringList(Object value) {
        if (!(value instanceof Collection<?> collection)) return value == null ? null : List.of(String.valueOf(value));
        List<String> result = new ArrayList<>(collection.size());
        for (Object item : collection) if (item != null) result.add(String.valueOf(item));
        return result;
    }

    private static double[] toArray(List<Double> values) {
        double[] result = new double[values.size()];
        for (int i = 0; i < values.size(); i++) result[i] = values.get(i);
        return result;
    }

    private static double[] listDoubleToArray(List<Double> dblist) {
        double[] dbs = new double[dblist.size()];
        int i = 0;
        for (Double db : dblist) {
            dbs[i++] = db != null ? db : 0.0;
        }
        return dbs;
    }

    private static Map<String, Object> makeNewStatRow(List<String> groupByFields,
                                                      List<Triple<String, String, String>> statDesc,
                                                      Map<String, Object> preRow,
                                                      Map<String, List<Object>> tempData) {
        Map<String, Object> newRow = new HashMap<>(groupByFields.size());
        if (!groupByFields.isEmpty()) {
            for (String field : groupByFields) {
                newRow.put(field, preRow.get(field));
            }
        }
        Map<String, List<Double>> tempDataDouble = new HashMap<>(statDesc.size());
        for (Triple<String, String, String> tr : statDesc) {
            if (!"concat".equals(tr.getRight()) && !"gather".equals(tr.getRight())) {
                tempData.forEach((key, value) -> {
                    List<Double> doubleList = new ArrayList<>();
                    for (Object o : value) {
                        Double db = NumberBaseOpt.castObjectToDouble(o);
                        if(db != null) {
                            doubleList.add(db);
                        }
                    }
                    tempDataDouble.put(key, doubleList);
                });
            }
        }
        List<Double> doubleList;
        // count | min | max | mean | sum | sumSq | prod | sumLog | geometricMean | variance | gather | concat
        for (Triple<String, String, String> tr : statDesc) {
            Object db;
            switch (tr.getRight()) {
                case "min":
                    doubleList = tempDataDouble.get(tr.getLeft());
                    if(doubleList!=null && !doubleList.isEmpty()) {
                        db = StatUtils.min(listDoubleToArray(tempDataDouble.get(tr.getLeft())));
                    } else {
                        db = StringBaseOpt.minString(tempData.get(tr.getLeft()));
                    }
                    break;
                case "max":
                    doubleList = tempDataDouble.get(tr.getLeft());
                    if(doubleList!=null && !doubleList.isEmpty()) {
                        db = StatUtils.max(listDoubleToArray(tempDataDouble.get(tr.getLeft())));
                    } else {
                        db = StringBaseOpt.maxString(tempData.get(tr.getLeft()));
                    }
                    break;
                case "mean":
                    // 计算平均值（均值）
                    db = StatUtils.mean(listDoubleToArray(tempDataDouble.get(tr.getLeft())));
                    break;
                case "sum":
                    // 计算总和
                    db = StatUtils.sum(listDoubleToArray(tempDataDouble.get(tr.getLeft())));
                    break;
                case "sumSq":
                    // 计算平方和（每个数值平方后求和）
                    db = StatUtils.sumSq(listDoubleToArray(tempDataDouble.get(tr.getLeft())));
                    break;
                case "prod":
                    // 计算乘积（所有数值相乘）
                    db = StatUtils.product(listDoubleToArray(tempDataDouble.get(tr.getLeft())));
                    break;
                case "sumLog":
                    // 计算对数和（每个数值取对数后求和）
                    db = StatUtils.sumLog(listDoubleToArray(tempDataDouble.get(tr.getLeft())));
                    break;
                case "geometricMean":
                    // 计算几何平均数（n个数值的n次方根）
                    db = StatUtils.geometricMean(listDoubleToArray(tempDataDouble.get(tr.getLeft())));
                    break;
                case "variance":
                    // 计算方差（衡量数据离散程度）
                    db = StatUtils.variance(listDoubleToArray(tempDataDouble.get(tr.getLeft())));
                    break;
                case "gather": // 作为集合提供
                    db = tempData.get(tr.getLeft());
                    break;
                /* percentile 这个没有实现*/
                case "concat": //连接字符串
                case "splitJ": {
                    List<Object> objects = tempData.get(tr.getLeft());
                    StringBuilder builder = new StringBuilder();
                    for (Object object : objects) {
                        builder.append(object);//.append(";");
                    }
                    db = builder.toString();
                    break;
                }
                case "countDistinct": { // distinct count
                    List<Object> objects = tempData.get(tr.getLeft());
                    Set<Object> objSet = CollectionsOpt.mapCollectionToSet(objects, (a)-> a );
                    db = objSet.size();
                    break;
                }
                default: // count
                    db = tempData.get(tr.getLeft()).size();
                    break;
            }
            newRow.put(tr.getLeft(), db);
        }
        return newRow;
    }


    /**
     * 分组统计 , 如果 List&gt;String&lt; groupbyFields 为null 或者 空 就是统计所有的（仅返回一行）
     *
     * @param inData        输入数据集
     * @param groupByFields 分组（排序）字段
     * @param statDesc      统计描述; 新字段名， 源字段名， 统计方式 （求和，最大，最小，平均，方差，标准差）
     * @return 返回数据集
     */
    public static Object statDataset(Object inData,
                                      List<String> groupByFields,
                                     List<Triple<String, String, String>>  statDesc) {
        if (inData == null) {//|| groupByFields == null
            return inData;
        }
        List<Map<String, Object>> data = DataSetOptUtil.objectToDataList(inData);
        if (data == null || data.isEmpty()) {
            return inData;
        }
        if(groupByFields==null){
            groupByFields=new ArrayList<>(0);
        }
        //按group by字段排序
        if (!groupByFields.isEmpty()) {
            DataSetOptUtil.sortByFields(data, groupByFields, DataSetOptUtil.SORT_NULL_AS_LAST);
        }

        List<Map<String, Object>> newData = new ArrayList<>();
        Map<String, Object> preRow = null;

        Map<String, List<Object>> tempData = new HashMap<>(statDesc.size());
        for (Triple<String, String, String> tr : statDesc) {
            tempData.put(tr.getLeft(), new ArrayList<>());
        }

        for (Map<String, Object> row : data) {
            if (0 != DataSetOptUtil.compareTwoRow(preRow, row, groupByFields, DataSetOptUtil.SORT_NULL_AS_FIRST)) {
                if (preRow != null) {
                    //保存newRow
                    Map<String, Object> newRow = makeNewStatRow(groupByFields, statDesc, preRow, tempData);
                    newData.add(newRow);
                }
                // 新建数据临时数据空间
                for (Triple<String, String, String> tr : statDesc) {
                    tempData.get(tr.getLeft()).clear();
                }
            }
            for (Triple<String, String, String> tr : statDesc) {
                //tempData.get(tr.getLeft()).add(NumberBaseOpt.castObjectToDouble(row.get(tr.getMiddle())));
                tempData.get(tr.getLeft()).add(row.get(tr.getMiddle()));
            }
            preRow = row;
        }

        if (preRow != null) {
            //保存newRow
            Map<String, Object> newRow = makeNewStatRow(groupByFields, statDesc, preRow, tempData);
            newData.add(newRow);
        }
        return newData;
    }

}
