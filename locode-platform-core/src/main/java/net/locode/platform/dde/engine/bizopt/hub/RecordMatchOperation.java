package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.dde.utils.RecordSimilarity;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * type: recordMatch
 * 可解释的相似记录候选匹配；纯计算，不写表，不生成黄金记录。
 * <p>功能：对左数据集的每条记录，在右数据集中找出相似候选，输出加权总分与字段分。
 * 每个匹配字段按指定算法（exact/normalized/levenshtein/jaroWinkler/contains）计算 [0,1]
 * 相似分，再按权重加权平均得到 totalScore；totalScore &gt;= threshold 视为命中。可选阻断字段
 * 先按精确/归一化键过滤右集，把 O(L×R) 笛卡尔降到 O(L×B)，避免候选爆炸。每个左记录的命中
 * 候选按总分降序、最多保留 maxCandidatesPerLeft 个，超出截断并标记 truncated。
 *
 * <p>使用场景（通用原语，不限于数据治理）：
 * <ul>
 *   <li>主数据/客户匹配：多源数据找出"可能是同一实体"的候选对，交人工确认后再合并。
 *       典型流程：多源 sqlQuery/http → recordMatch → sqlWrite 候选表 → 页面/工作流确认
 *       → map/assignment 生成合并对象 → sqlWrite 项目主数据表；</li>
 *   <li>同集去重：dedupeMode=true 时 leftData 与 rightData 为同一数据集，找出重复候选组，
 *       再用 stat/map 生成组摘要；</li>
 *   <li>跨系统对账、地址/商品/身份等"两个集合间找相似项"的场景。</li>
 * </ul>
 * 只输出候选对与可解释分数，不自动合并、不生成黄金记录——合并决策由项目表/页面/工作流负责。
 * @author codefan
 */
@Service("recordMatchOperation")
public class RecordMatchOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "record-match-v1";
    private static final int DEFAULT_MAX_CANDIDATES = 10;
    private static final int HARD_MAX_CANDIDATES = 1000;
    private static final long DEFAULT_MAX_CANDIDATE_PAIRS = 1_000_000L;
    private static final long HARD_MAX_CANDIDATE_PAIRS = 5_000_000L;
    private static final double DEFAULT_THRESHOLD = 0.5;
    /** 阻断键字段分隔符（ASCII 单元分隔符 0x1F），数据中罕见，避免多字段值拼接碰撞。 */
    private static final String BLOCK_SEPARATOR = String.valueOf((char) 0x1F);
    /** 阻断键中 null 字段的占位（ASCII 0x00），与非 null 的空串区分。 */
    private static final String NULL_BLOCK_TOKEN = String.valueOf((char) 0);

    private final MessageSource messageSource;

    public RecordMatchOperation(MessageSource messageSource) {
        this.messageSource = messageSource;
    }

    private record MatchField(String leftField, String rightField, String algorithm, double weight) {
    }

    private record BlockingField(String leftField, String rightField, String algorithm) {
    }

    /**
     * type: recordMatch
     * 可解释的相似记录候选匹配；纯计算，不写表，不生成黄金记录。
     * leftData : "左数据集，对象或数组，必填",
     * rightData : "右数据集，对象或数组，必填",
     * matchFields : "匹配字段配置数组，必填；每项 {leftField, rightField, algorithm, weight}；algorithm 可选 exact/normalized/levenshtein/jaroWinkler/contains，默认 exact；weight 默认 1",
     * blockingFields : "可选阻断字段数组；配置后按阻断键先过滤右集再精比较，把 O(L×R) 降为 O(L×B)；每项 {leftField, rightField, algorithm}，algorithm 只支持 exact/normalized，默认 exact",
     * threshold : "命中阈值，0~1，默认 0.5；加权总分 >= threshold 视为命中",
     * maxCandidatesPerLeft : "每个左记录最多输出的命中候选数，默认 10，上限 1000；超过按总分降序截断并标记 truncated",
     * maxCandidatePairs : "最多精比较候选对数，默认1000000，上限5000000；超过直接失败，避免无界笛卡尔计算",
     * leftKeyField/rightKeyField : "可选稳定业务键字段；未配置时尝试 id/code/key，找不到时仅输出索引并标记 keyStable=false",
     * includeSourceRecords : "是否在候选中回传左右原始记录，默认 false；敏感数据场景应保持关闭",
     * dedupeMode : "true|false, 可选，默认 false；为 true 时视为同集去重，跳过右序号 <= 左序号的对（leftData 必须与 rightData 为同一数据集）",
     * 节点数据集输出 {matched:[{leftIndex,rightIndex,leftKey,rightKey,left,right,totalScore,fieldScores,candidateStatus}], summary, truncated, algorithmVersion, similarityAlgorithmVersion}。
     * summary 含 matchedPairs/leftWithMatch/leftWithoutMatch/candidateExamined(精比较对数)/rejectedPairs/missingFieldPairs/discardedPairs(截断丢弃数)/elapsedMillis/blockingUsed。
     * 敏感值不进入日志；候选总数受 maxCandidatesPerLeft 和节点输出行数限额双重约束。
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        Object leftRaw = OptNodeParamUtil.getParam(bizOptNode, varTrans, "leftData");
        Object rightRaw = OptNodeParamUtil.getParam(bizOptNode, varTrans, "rightData");
        List<Map<String, Object>> leftList = toRowList(leftRaw);
        List<Map<String, Object>> rightList = toRowList(rightRaw);
        int inputCount = leftList.size() + rightList.size();
        dataOptContext.recordCurrentInputCount(inputCount);
        dataOptContext.checkInputRows(inputCount);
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
                return invalid("recordMatch matchFields 必须是对象数组");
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
            if (!isSupportedAlgorithm(algorithm)) {
                return invalid("recordMatch 不支持匹配算法: " + algorithm);
            }
            Double weightObj = mf.getDouble("weight");
            double weight = weightObj == null ? 1.0 : weightObj;
            if (!Double.isFinite(weight) || weight < 0) {
                return invalid("recordMatch weight 必须是非负有限数");
            }
            fields.add(new MatchField(leftField, rightField, algorithm, weight));
        }
        if (fields.isEmpty() || fields.stream().mapToDouble(MatchField::weight).sum() <= 0) {
            return invalid("recordMatch 至少需要一个正权重匹配字段");
        }

        double threshold = OptNodeParamUtil.getDoubleParam(bizOptNode, varTrans, "threshold", DEFAULT_THRESHOLD);
        if (!Double.isFinite(threshold) || threshold < 0 || threshold > 1) {
            return invalid("recordMatch threshold 必须在 0~1 之间");
        }
        int maxCandidates = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "maxCandidatesPerLeft", DEFAULT_MAX_CANDIDATES);
        if (maxCandidates <= 0 || maxCandidates > HARD_MAX_CANDIDATES) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                "recordMatch maxCandidatesPerLeft 必须在 1~" + HARD_MAX_CANDIDATES + " 之间");
        }
        long maxCandidatePairs = OptNodeParamUtil.getLongParam(
            bizOptNode, varTrans, "maxCandidatePairs", DEFAULT_MAX_CANDIDATE_PAIRS);
        if (maxCandidatePairs <= 0 || maxCandidatePairs > HARD_MAX_CANDIDATE_PAIRS) {
            return invalid("recordMatch maxCandidatePairs 必须在 1~" + HARD_MAX_CANDIDATE_PAIRS + " 之间");
        }
        String leftKeyField = StringUtils.trimToNull(
            OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "leftKeyField", null));
        String rightKeyField = StringUtils.trimToNull(
            OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "rightKeyField", null));
        boolean includeSourceRecords = OptNodeParamUtil.getBooleanParam(
            bizOptNode, varTrans, "includeSourceRecords", false);
        boolean dedupeMode = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "dedupeMode", false);
        if (dedupeMode && leftRaw != rightRaw) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                "recordMatch dedupeMode=true 时 leftData 与 rightData 必须为同一数据集");
        }

        // 阻断字段：配置后先按阻断键对右集建索引，将 O(L×R) 笛卡尔精比较降为 O(L×B)。
        // 阻断算法仅接受轻量的 exact/normalized，避免在阻断阶段执行字符串相似度。
        List<BlockingField> blockingFields = new ArrayList<>();
        JSONArray blockingArr = OptNodeParamUtil.getArrayParam(bizOptNode, varTrans, "blockingFields");
        if (blockingArr != null) {
            for (Object o : blockingArr) {
                if (!(o instanceof JSONObject bf)) {
                    return invalid("recordMatch blockingFields 必须是对象数组");
                }
                String lf = bf.getString("leftField");
                String rf = bf.getString("rightField");
                if (StringUtils.isBlank(lf) || StringUtils.isBlank(rf)) {
                    return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "recordMatch blockingFields 每项必须包含 leftField 和 rightField");
                }
                String bAlg = bf.getString("algorithm");
                if (StringUtils.isBlank(bAlg)) {
                    bAlg = RecordSimilarity.ALG_EXACT;
                }
                if (!RecordSimilarity.ALG_EXACT.equalsIgnoreCase(bAlg)
                    && !RecordSimilarity.ALG_NORMALIZED.equalsIgnoreCase(bAlg)) {
                    return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "recordMatch blockingFields algorithm 只支持 exact/normalized");
                }
                blockingFields.add(new BlockingField(lf, rf, bAlg));
            }
        }

        // 阻断索引：右集按阻断键分组。未配置阻断字段时为 null，退化为全笛卡尔（兼容旧行为）。
        Map<String, List<Integer>> rightBlockIndex = null;
        if (!blockingFields.isEmpty()) {
            rightBlockIndex = new HashMap<>();
            for (int j = 0; j < rightList.size(); j++) {
                String key = blockingKey(rightList.get(j), blockingFields, false);
                rightBlockIndex.computeIfAbsent(key, k -> new ArrayList<>()).add(j);
            }
        }

        long theoreticalPairs = safeMultiply(leftList.size(), rightList.size());
        if (dedupeMode) {
            theoreticalPairs = Math.min(theoreticalPairs,
                ((long) leftList.size() * Math.max(0, leftList.size() - 1)) / 2);
        }
        if (rightBlockIndex == null && theoreticalPairs > maxCandidatePairs) {
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED,
                I18nSupport.getMessage("dde.704.recordmatch_no_blocking_pairs_exceed",
                    theoreticalPairs, maxCandidatePairs));
        }

        JSONArray matched = new JSONArray();
        boolean truncated = false;
        int leftWithMatch = 0;
        int emitted = 0;
        long discardedPairs = 0;
        long rejectedPairs = 0;
        long missingFieldPairs = 0;
        long candidateExamined = 0;
        long blockingCandidateTotal = 0;
        long startMillis = System.currentTimeMillis();

        // 非阻断模式预构造全量右索引一次，避免在左记录循环内重复装箱。
        List<Integer> allRightIdxs = rightBlockIndex == null
            ? new ArrayList<>(rightList.size()) : null;
        if (allRightIdxs != null) {
            for (int j = 0; j < rightList.size(); j++) {
                allRightIdxs.add(j);
            }
        }

        for (int i = 0; i < leftList.size(); i++) {
            dataOptContext.checkExecutionAllowed();
            Map<String, Object> left = leftList.get(i);
            // 候选索引：阻断时为命中的阻断桶，否则为全量右集。
            List<Integer> candidateIdxs;
            if (rightBlockIndex != null) {
                candidateIdxs = rightBlockIndex.get(blockingKey(left, blockingFields, true));
                if (candidateIdxs == null || candidateIdxs.isEmpty()) {
                    continue;
                }
                blockingCandidateTotal += candidateIdxs.size();
            } else {
                candidateIdxs = allRightIdxs;
            }
            PriorityQueue<Candidate> cands = new PriorityQueue<>(
                Comparator.comparingDouble(Candidate::totalScore));
            int leftHitCount = 0;
            for (int j : candidateIdxs) {
                if (dedupeMode && j <= i) {
                    continue;
                }
                candidateExamined++;
                dataOptContext.checkCandidateCount(candidateExamined);
                if (candidateExamined > maxCandidatePairs) {
                    throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED,
                        I18nSupport.getMessage("dde.704.recordmatch_pairs_exceed_limit",
                            maxCandidatePairs));
                }
                if ((candidateExamined & 1023L) == 0) {
                    dataOptContext.checkExecutionAllowed();
                }
                if (hasMissingMatchField(fields, left, rightList.get(j))) {
                    missingFieldPairs++;
                }
                Candidate c = scorePair(fields, left, rightList.get(j), j, threshold);
                if (c != null) {
                    leftHitCount++;
                    if (cands.size() < maxCandidates) {
                        cands.add(c);
                    } else if (c.totalScore() > cands.peek().totalScore()) {
                        cands.poll();
                        cands.add(c);
                    }
                }
                if (c == null) {
                    rejectedPairs++;
                }
            }
            if (leftHitCount == 0) {
                continue;
            }
            leftWithMatch++;
            if (leftHitCount > maxCandidates) {
                truncated = true;
                discardedPairs += leftHitCount - maxCandidates;
            }
            List<Candidate> sortedCandidates = new ArrayList<>(cands);
            sortedCandidates.sort(Comparator.comparingDouble(Candidate::totalScore).reversed());
            for (Candidate c : sortedCandidates) {
                JSONObject pair = new JSONObject(new LinkedHashMap<>());
                pair.put("leftIndex", i);
                pair.put("rightIndex", c.rightIndex());
                Object leftKey = resolveKey(left, leftKeyField, i);
                Object rightKey = resolveKey(rightList.get(c.rightIndex()), rightKeyField, c.rightIndex());
                pair.put("leftKey", leftKey);
                pair.put("rightKey", rightKey);
                pair.put("keyStable", isStableKey(left, leftKeyField) &&
                    isStableKey(rightList.get(c.rightIndex()), rightKeyField));
                if (includeSourceRecords) {
                    pair.put("left", left);
                    pair.put("right", rightList.get(c.rightIndex()));
                }
                pair.put("totalScore", round(c.totalScore()));
                pair.put("fieldScores", c.fieldScores());
                pair.put("candidateStatus", "hit");
                emitted++;
                dataOptContext.checkOutputRows(emitted);
                matched.add(pair);
            }
        }
        long elapsedMillis = System.currentTimeMillis() - startMillis;

        JSONObject result = new JSONObject(new LinkedHashMap<>());
        result.put("matched", matched);
        JSONObject summary = new JSONObject(new LinkedHashMap<>());
        summary.put("leftTotal", leftList.size());
        summary.put("rightTotal", rightList.size());
        summary.put("matchedPairs", emitted);
        summary.put("leftWithMatch", leftWithMatch);
        summary.put("leftWithoutMatch", leftList.size() - leftWithMatch);
        summary.put("candidateExamined", candidateExamined);
        summary.put("rejectedPairs", rejectedPairs);
        summary.put("missingFieldPairs", missingFieldPairs);
        summary.put("discardedPairs", discardedPairs);
        summary.put("elapsedMillis", elapsedMillis);
        summary.put("blockingUsed", !blockingFields.isEmpty());
        summary.put("sourceRecordsIncluded", includeSourceRecords);
        if (rightBlockIndex != null) {
            summary.put("blockingCandidateTotal", blockingCandidateTotal);
        }
        result.put("summary", summary);
        result.put("truncated", truncated);
        result.put("algorithmVersion", ALGORITHM_VERSION);
        result.put("similarityAlgorithmVersion", RecordSimilarity.ALGORITHM_VERSION);
        dataOptContext.recordCurrentTruncated(truncated);
        dataOptContext.checkOutputForPublication(result, emitted);
        bizModel.putDataSet(bizOptNode.getId(), result);
        return BizOptUtil.createResponseSuccessData(emitted);
    }

    /** 对一对记录按 matchFields 计算加权总分；低于阈值返回 null（不命中）。 */
    private static Candidate scorePair(List<MatchField> fields, Map<String, Object> left,
                                       Map<String, Object> right, int rightIndex, double threshold) {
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
        return totalScore >= threshold ? new Candidate(rightIndex, totalScore, fieldScores) : null;
    }

    /** 计算阻断键：按阻断字段顺序拼接（左记录取 leftField，右记录取 rightField）。 */
    private static String blockingKey(Map<String, Object> row, List<BlockingField> bfs, boolean leftSide) {
        StringBuilder sb = new StringBuilder();
        for (BlockingField bf : bfs) {
            String field = leftSide ? bf.leftField() : bf.rightField();
            Object value = row.get(field);
            if (value == null) {
                sb.append(BLOCK_SEPARATOR).append(NULL_BLOCK_TOKEN);
                continue;
            }
            String token = StringBaseOpt.objectToString(value);
            if (RecordSimilarity.ALG_NORMALIZED.equalsIgnoreCase(bf.algorithm())) {
                token = token.trim().toLowerCase().replaceAll("\\s+", "");
            }
            sb.append(BLOCK_SEPARATOR).append(token);
        }
        return sb.toString();
    }

    private static ResponseData invalid(String message) {
        return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, message);
    }

    private static boolean isSupportedAlgorithm(String algorithm) {
        if (algorithm == null) {
            return false;
        }
        return switch (algorithm.toLowerCase(Locale.ROOT)) {
            case RecordSimilarity.ALG_EXACT,
                RecordSimilarity.ALG_NORMALIZED,
                RecordSimilarity.ALG_LEVENSHTEIN,
                RecordSimilarity.ALG_JARO_WINKLER,
                RecordSimilarity.ALG_CONTAINS,
                "jaro_winkler", "jaro" -> true;
            default -> false;
        };
    }

    private static long safeMultiply(long left, long right) {
        if (left <= 0 || right <= 0) {
            return 0;
        }
        if (left > Long.MAX_VALUE / right) {
            return Long.MAX_VALUE;
        }
        return left * right;
    }

    private static boolean hasMissingMatchField(List<MatchField> fields,
                                                Map<String, Object> left,
                                                Map<String, Object> right) {
        for (MatchField field : fields) {
            if (isBlankValue(left.get(field.leftField())) || isBlankValue(right.get(field.rightField()))) {
                return true;
            }
        }
        return false;
    }

    private static boolean isBlankValue(Object value) {
        return value == null || (value instanceof CharSequence sequence
            && StringUtils.isBlank(sequence.toString()));
    }

    private static Object resolveKey(Map<String, Object> row, String configuredField, int index) {
        if (StringUtils.isNotBlank(configuredField) && row.containsKey(configuredField)) {
            return row.get(configuredField);
        }
        for (String field : List.of("id", "code", "key")) {
            if (row.containsKey(field) && !isBlankValue(row.get(field))) {
                return row.get(field);
            }
        }
        return index;
    }

    private static boolean isStableKey(Map<String, Object> row, String configuredField) {
        if (StringUtils.isNotBlank(configuredField)) {
            return row.containsKey(configuredField) && !isBlankValue(row.get(configuredField));
        }
        for (String field : List.of("id", "code", "key")) {
            if (row.containsKey(field) && !isBlankValue(row.get(field))) {
                return true;
            }
        }
        return false;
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
        result.put("similarityAlgorithmVersion", RecordSimilarity.ALGORITHM_VERSION);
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
