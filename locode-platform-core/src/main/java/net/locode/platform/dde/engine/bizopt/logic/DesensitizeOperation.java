package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.security.DesensitizeOptUtils;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;

public class DesensitizeOperation implements BizOperation {
    public static final String ALGORITHM_VERSION = "desensitize-v1";

    /**
     * type: desensitize
     * 脱敏 对目标数据进行脱敏
     * targetData : {
     *     "__type__": "leftValue",
     *     "value": "变量表达式.通常指向一个数据集"
     * },
     * desensitizeFields : {
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "fieldName"，
     *        value: "rule; 脱密规则",
     *      }
     *    ]
     *}
     * 保留参数名 desensitizeFields，不改为 policies。该参数也可通过 variable 引用运行时
     * Map（例如 {"phone":"phone"}），或引用规则行数组：
     * [ {"field":"phone","rule":"phone"}, {"key":"email","value":"email"} ]。
     * 规则名必须是平台固定的脱敏规则；字段重复、未知规则或目标不是对象/对象数组时，
     * 在原地修改前失败。targetData 使用 leftValue，成功后保持原地覆盖和原有输出形态。
     * 脱敏操作
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 脱敏后的数据集
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        dataOptContext.recordCurrentTruncated(false);

        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        LeftRightPair<String, Object> targetData = OptNodeParamUtil.getLeftValue(bizOptNode, varTrans, "targetData");
        LeftRightPair<String, String> targetId =  ReflectionOpt.splitLabel(targetData.getLeft());

        Map<String, String> mapInfo = resolveDesensitizeFields(
            OptNodeParamUtil.getParam(bizOptNode, varTrans, "desensitizeFields"));
        Object data = targetData.getRight();
        int count = DataSetOptUtil.fetchDataSize(data);
        dataOptContext.recordCurrentInputCount(count);
        dataOptContext.checkInputRows(count);
        if (mapInfo == null || mapInfo.isEmpty() || data == null) {
            return BizOptUtil.createResponseSuccessData(count);
        }
        Map<String, DesensitizeOptUtils.SensitiveTypeEnum> options = new HashMap<>(mapInfo.size());
        for (Map.Entry<String, String> entry : mapInfo.entrySet()) {
            DesensitizeOptUtils.SensitiveTypeEnum type =
                DesensitizeOptUtils.mapSensitiveType(entry.getValue());
            if (type == DesensitizeOptUtils.SensitiveTypeEnum.NONE
                && entry.getValue() != null && !entry.getValue().isBlank()) {
                throw new com.centit.support.common.ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                    "未知脱敏规则: " + entry.getValue());
            }
            if (entry.getKey() == null || entry.getKey().isBlank()) {
                throw new com.centit.support.common.ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                    "脱敏字段未配置");
            }
            if (type != DesensitizeOptUtils.SensitiveTypeEnum.NONE) {
                options.put(entry.getKey(), type);
            }
        }
        dataOptContext.rejectInPlaceMaxBytes("desensitize");
        dataOptContext.checkOutputRows(count);

        // 先逐行验证规则和字段形态，不改任何输入对象。
        forEachMap(data, row -> {
            dataOptContext.checkExecutionAllowed();
            for (Map.Entry<String, DesensitizeOptUtils.SensitiveTypeEnum> entry : options.entrySet()) {
                DesensitizeOptUtils.desensitize(
                    StringBaseOpt.castObjectToString(row.get(entry.getKey())), entry.getValue());
            }
        });
        // 验证完成后再一次应用；不保存旧值或副本。
        forEachMap(data, row -> {
            dataOptContext.checkExecutionAllowed();
            DesensitizeOptUtils.desensitize(row, options);
        });
        BizOptUtil.setTargetData(bizModel, targetId, data);
        return BizOptUtil.createResponseSuccessData(count);
    }

    private static Map<String, String> resolveDesensitizeFields(Object configuredFields) {
        if (configuredFields == null) {
            return null;
        }
        if (configuredFields instanceof Map<?, ?> fieldMap) {
            Map<String, String> result = new HashMap<>(fieldMap.size());
            for (Map.Entry<?, ?> entry : fieldMap.entrySet()) {
                result.put(StringBaseOpt.castObjectToString(entry.getKey()),
                    StringBaseOpt.castObjectToString(entry.getValue()));
            }
            return result;
        }
        if (configuredFields instanceof Collection<?> ruleRows) {
            Map<String, String> result = new HashMap<>(ruleRows.size());
            for (Object value : ruleRows) {
                if (!(value instanceof Map<?, ?> ruleRow)) {
                    throw new com.centit.support.common.ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                        "desensitizeFields 运行时规则必须是对象数组");
                }
                String field = StringBaseOpt.castObjectToString(
                    ruleRow.containsKey("field") ? ruleRow.get("field") : ruleRow.get("key"));
                String rule = StringBaseOpt.castObjectToString(
                    ruleRow.containsKey("rule") ? ruleRow.get("rule") : ruleRow.get("value"));
                if (field == null || field.isBlank()) {
                    throw new com.centit.support.common.ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                        "脱敏字段未配置");
                }
                if (result.containsKey(field)) {
                    throw new com.centit.support.common.ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                        "脱敏字段重复配置: " + field);
                }
                result.put(field, rule);
            }
            return result;
        }
        throw new com.centit.support.common.ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
            "desensitizeFields 必须是字段规则映射或规则对象数组");
    }

    @FunctionalInterface
    private interface MapConsumer {
        void accept(Map<String, Object> row) throws Exception;
    }

    @SuppressWarnings("unchecked")
    private static void forEachMap(Object data, MapConsumer consumer) throws Exception {
        if (data instanceof Map<?, ?> map) {
            consumer.accept((Map<String, Object>) map);
            return;
        }
        if (data instanceof Collection<?> collection) {
            for (Object value : collection) {
                if (!(value instanceof Map<?, ?> map)) {
                    throw new com.centit.support.common.ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                        "desensitize 目标数据必须是对象或对象数组");
                }
                consumer.accept((Map<String, Object>) map);
            }
            return;
        }
        throw new com.centit.support.common.ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
            "desensitize 目标数据必须是对象或对象数组");
    }
}
