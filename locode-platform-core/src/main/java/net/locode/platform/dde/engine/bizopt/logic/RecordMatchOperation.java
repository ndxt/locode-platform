package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.dde.utils.RecordSimilarity;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * type: recordMatch
 * 可解释的相似记录候选匹配；纯计算，不写表，不生成黄金记录。
 * leftData : "左数据集，对象或数组，必填",
 * rightData : "右数据集，对象或数组，必填",
 * matchFields : "匹配字段配置数组，必填；每项 {leftField, rightField, algorithm, weight}；algorithm 可选 exact/normalized/levenshtein/jaroWinkler/contains，默认 exact；weight 默认 1",
 * threshold : "命中阈值，0~1，默认 0.5；加权总分 >= threshold 视为命中",
 * maxCandidatesPerLeft : "每个左记录最多输出的命中候选数，默认 10，上限 1000；超过按总分降序截断并标记 truncated",
 * dedupeMode : "true|false, 可选，默认 false；为 true 时视为同集去重，跳过右序号 <= 左序号的对（leftData 应与 rightData 相同）",
 * 节点数据集输出 {matched:[{leftIndex,rightIndex,left,right,totalScore,fieldScores}], summary, truncated, algorithmVersion}。
 * 敏感值不进入日志；候选总数受 maxCandidatesPerLeft 和节点输出行数限额双重约束。
 * @param bizModel 业务模型数据
 * @param bizOptNode 操作节点配置信息
 * @param dataOptContext 数据操作上下文
 * @return 运行结果
 */
@Service("recordMatchOperation")
public class RecordMatchOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "record-match-v1";
    private static final int DEFAULT_MAX_CANDIDATES = 10;
    private static final int HARD_MAX_CANDIDATES = 1000;
    private static final double DEFAULT_THRESHOLD = 0.5;

    private final MessageSource messageSource;

    public RecordMatchOperation(MessageSource messageSource) {
        this.messageSource = messageSource;
    }

    private record MatchField(String leftField, String rightField, String algorithm, double weight) {
    }

    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        Object leftRaw = OptNodeParamUtil.getParam(bizOptNode, varTrans, "leftData");
        Object rightRaw = OptNodeParamUtil.getParam(bizOptNode, varTrans, "rightData");
        List<Map<String, Object>> leftList = toRowList(leftRaw);
        List<Map<String, Object>> rightList = toRowList(rightRaw);
        if (leftList.isEmpty() || rightList.isEmpty()) {
            JSONObject empty = emptyResult();
            bizModel.putDataSet(bizOptNode.getId(), empty);
            return BizOptUtil.createResponseSuccessData(0);
        }

        JSONArray matchFieldsArr = OptNodeParamUtil.getArrayParam(bizOptNode, varTrans, "matchFields");
        if (matchFieldsArr == null || matchFieldsArr.isEmpty()) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"matchFields"}, dataOptContext.getLocale()));
        }
        List<MatchField> fields = new ArrayList<>();
        for (Object o : matchFieldsArr) {
            if (!(o instanceof JSONObject mf)) {
                continue;
            }
            String leftField = mf.getString("leftField");
            String rightField = mf.getString("rightField");
            if (StringUtils.isBlank(leftField) || StringUtils.isBlank(rightField)) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "recordMatch matchFields 每项必须包含 leftField 和 rightField");
            }
            String algorithm = mf.getString("algorithm");
            if (StringUtils.isBlank(algorithm)) {
                algorithm = RecordSimilarity.ALG_EXACT;
            }
            Double weightObj = mf.getDouble("weight");
            double weight = weightObj == null ? 1.0 : weightObj;
            fields.add(new MatchField(leftField, rightField, algorithm, weight));
        }

        double threshold = OptNodeParamUtil.getDoubleParam(bizOptNode, varTrans, "threshold", DEFAULT_THRESHOLD);
        int maxCandidates = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "maxCandidatesPerLeft", DEFAULT_MAX_CANDIDATES);
        if (maxCandidates <= 0 || maxCandidates > HARD_MAX_CANDIDATES) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                "recordMatch maxCandidatesPerLeft 必须在 1~" + HARD_MAX_CANDIDATES + " 之间");
        }
        boolean dedupeMode = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "dedupeMode", false);

        JSONArray matched = new JSONArray();
        boolean truncated = false;
        int leftWithMatch = 0;
        int emitted = 0;

        for (int i = 0; i < leftList.size(); i++) {
            Map<String, Object> left = leftList.get(i);
            List<Candidate> cands = new ArrayList<>();
            for (int j = 0; j < rightList.size(); j++) {
                if (dedupeMode && j <= i) {
                    continue;
                }
                Map<String, Object> right = rightList.get(j);
                double weighted = 0;
                double weightSum = 0;
                Map<String, Double> fieldScores = new LinkedHashMap<>();
                for (MatchField mf : fields) {
                    double fs = RecordSimilarity.score(mf.algorithm(), left.get(mf.leftField()), right.get(mf.rightField()));
                    weighted += fs * mf.weight();
                    weightSum += mf.weight();
                    fieldScores.put(mf.leftField(), fs);
                }
                double totalScore = weightSum > 0 ? weighted / weightSum : 0;
                if (totalScore >= threshold) {
                    cands.add(new Candidate(j, totalScore, fieldScores));
                }
            }
            if (cands.isEmpty()) {
                continue;
            }
            leftWithMatch++;
            cands.sort(Comparator.comparingDouble(Candidate::totalScore).reversed());
            if (cands.size() > maxCandidates) {
                truncated = true;
                cands = cands.subList(0, maxCandidates);
            }
            for (Candidate c : cands) {
                JSONObject pair = new JSONObject(new LinkedHashMap<>());
                pair.put("leftIndex", i);
                pair.put("rightIndex", c.rightIndex);
                pair.put("left", left);
                pair.put("right", rightList.get(c.rightIndex));
                pair.put("totalScore", round(c.totalScore));
                pair.put("fieldScores", c.fieldScores);
                emitted++;
                dataOptContext.checkOutputRows(emitted);
                matched.add(pair);
            }
        }

        JSONObject result = new JSONObject(new LinkedHashMap<>());
        result.put("matched", matched);
        JSONObject summary = new JSONObject(new LinkedHashMap<>());
        summary.put("leftTotal", leftList.size());
        summary.put("rightTotal", rightList.size());
        summary.put("matchedPairs", emitted);
        summary.put("leftWithMatch", leftWithMatch);
        summary.put("leftWithoutMatch", leftList.size() - leftWithMatch);
        result.put("summary", summary);
        result.put("truncated", truncated);
        result.put("algorithmVersion", ALGORITHM_VERSION);
        dataOptContext.recordCurrentTruncated(truncated);
        dataOptContext.checkOutputForPublication(result, emitted);
        bizModel.putDataSet(bizOptNode.getId(), result);
        return BizOptUtil.createResponseSuccessData(emitted);
    }

    private static JSONObject emptyResult() {
        JSONObject result = new JSONObject(new LinkedHashMap<>());
        result.put("matched", new JSONArray());
        JSONObject summary = new JSONObject(new LinkedHashMap<>());
        summary.put("leftTotal", 0);
        summary.put("rightTotal", 0);
        summary.put("matchedPairs", 0);
        result.put("summary", summary);
        result.put("truncated", false);
        result.put("algorithmVersion", ALGORITHM_VERSION);
        return result;
    }

    private static double round(double v) {
        return Math.round(v * 10000) / 10000.0;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> toRowList(Object data) {
        List<Map<String, Object>> list = new ArrayList<>();
        if (data == null) {
            return list;
        }
        if (data instanceof List<?> arr) {
            for (Object o : arr) {
                if (o instanceof Map<?, ?> m) {
                    list.add((Map<String, Object>) m);
                }
            }
        } else if (data instanceof Map<?, ?> m) {
            list.add((Map<String, Object>) m);
        }
        return list;
    }

    private record Candidate(int rightIndex, double totalScore, Map<String, Double> fieldScores) {
    }
}
