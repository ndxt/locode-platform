package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.analysis.RecordMatchOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Test;
import org.springframework.context.MessageSource;
import org.springframework.context.support.ResourceBundleMessageSource;

import java.util.Locale;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;

/**
 * recordMatch 算子级契约测试：候选截断、阈值边界、权重/算法校验、稳定业务键、
 * 同集去重、敏感数据回传策略，以及两个非治理复用场景（通讯录去重、商品 SKU 候选匹配）。
 * <p>阻断索引、候选上限、限额与发布安全相关用例见 {@link DdeOperatorSafetyContractTest}。
 *
 * @author codefan
 */
class RecordMatchOperationContractTest {

    @Test
    void truncatesByMaxCandidatesPerLeft() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(JSONObject.of("id", "L1", "name", "a")));
        model.putDataSet("right", JSONArray.of(
            JSONObject.of("id", "R1", "name", "a"),
            JSONObject.of("id", "R2", "name", "a"),
            JSONObject.of("id", "R3", "name", "a")));
        JSONObject params = baseParams();
        params.put("matchFields", JSONArray.of(JSONObject.of("leftField", "name", "rightField", "name")));
        params.put("maxCandidatesPerLeft", 1);

        JSONObject result = run(params, model);

        assertTrue(result.getBooleanValue("truncated"), "超出 maxCandidatesPerLeft 应标记 truncated");
        assertEquals(1, result.getJSONArray("matched").size(), "每条左记录最多输出 1 个候选");
        assertEquals(2, result.getJSONObject("summary").getIntValue("discardedPairs"), "应丢弃 2 个多余命中");
        assertEquals("hit", result.getJSONArray("matched").getJSONObject(0).getString("candidateStatus"));
    }

    @Test
    void thresholdOneOnlyExactMatchesKeepRejectedCount() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(JSONObject.of("id", "L1", "name", "a")));
        model.putDataSet("right", JSONArray.of(
            JSONObject.of("id", "R1", "name", "a"),
            JSONObject.of("id", "R2", "name", "b")));
        JSONObject params = baseParams();
        params.put("matchFields", JSONArray.of(JSONObject.of("leftField", "name", "rightField", "name")));
        params.put("threshold", 1.0);

        JSONObject result = run(params, model);

        assertEquals(1, result.getJSONArray("matched").size(), "threshold=1 时仅精确命中保留");
        assertEquals(1, result.getJSONObject("summary").getIntValue("rejectedPairs"),
            "未达阈值的对计入 rejectedPairs 而非静默丢弃");
    }

    @Test
    void rejectsOutOfRangeThreshold() {
        assertTrue(rejects(p -> p.put("threshold", 1.5)), "threshold>1 应拒绝");
        assertTrue(rejects(p -> p.put("threshold", -0.1)), "threshold<0 应拒绝");
    }

    @Test
    void rejectsNegativeOrZeroTotalWeight() {
        assertTrue(rejects(p -> p.put("matchFields", JSONArray.of(
            JSONObject.of("leftField", "name", "rightField", "name", "weight", -1)))),
            "负权重应拒绝");
        assertTrue(rejects(p -> p.put("matchFields", JSONArray.of(
            JSONObject.of("leftField", "name", "rightField", "name", "weight", 0),
            JSONObject.of("leftField", "city", "rightField", "city", "weight", 0)))),
            "权重和为 0 应拒绝，避免静默得到 0 分");
    }

    @Test
    void rejectsUnknownAlgorithm() {
        assertTrue(rejects(p -> p.put("matchFields", JSONArray.of(
            JSONObject.of("leftField", "name", "rightField", "name", "algorithm", "fuzzy")))),
            "未知算法应在算子层拒绝，不静默退化为 exact");
    }

    @Test
    void includesSourceRecordsOnlyWhenExplicitlyEnabled() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(JSONObject.of("id", "L1", "name", "a")));
        model.putDataSet("right", JSONArray.of(JSONObject.of("id", "R1", "name", "a")));
        JSONObject params = baseParams();
        params.put("matchFields", JSONArray.of(JSONObject.of("leftField", "name", "rightField", "name")));
        params.put("includeSourceRecords", true);

        JSONObject pair = run(params, model).getJSONArray("matched").getJSONObject(0);
        assertTrue(pair.containsKey("left"), "显式开启后回传左记录");
        assertTrue(pair.containsKey("right"), "显式开启后回传右记录");
    }

    @Test
    void dedupeModeEmitsOnlyUpperTrianglePairs() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("ds", JSONArray.of(
            JSONObject.of("id", 1, "name", "a"),
            JSONObject.of("id", 2, "name", "a")));
        JSONObject params = new JSONObject();
        params.put("leftData", JSONObject.of("__type__", "variable", "value", "ds"));
        params.put("rightData", JSONObject.of("__type__", "variable", "value", "ds"));
        params.put("matchFields", JSONArray.of(JSONObject.of("leftField", "name", "rightField", "name")));
        params.put("dedupeMode", true);

        JSONArray matched = run(params, model).getJSONArray("matched");
        assertEquals(1, matched.size(), "同集去重只产出上三角候选对，避免自配对与重复");
        JSONObject pair = matched.getJSONObject(0);
        assertEquals(0, pair.getIntValue("leftIndex"));
        assertEquals(1, pair.getIntValue("rightIndex"));
    }

    @Test
    void keyStableFalseWhenNoKeyFieldConfiguredOrPresent() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(new JSONObject().fluentPut("name", "a")));
        model.putDataSet("right", JSONArray.of(new JSONObject().fluentPut("name", "a")));
        JSONObject params = baseParams();
        params.put("matchFields", JSONArray.of(JSONObject.of("leftField", "name", "rightField", "name")));

        JSONObject pair = run(params, model).getJSONArray("matched").getJSONObject(0);
        assertFalse(pair.getBooleanValue("keyStable"), "无业务键时 keyStable=false，提示下游不要仅依赖索引");
        assertEquals(0, pair.getIntValue("leftKey"), "回退为左索引");
    }

    @Test
    void emptyInputReturnsEmptyResult() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("left", new JSONArray());
        model.putDataSet("right", JSONArray.of(JSONObject.of("id", "R1", "name", "a")));
        JSONObject params = baseParams();
        params.put("matchFields", JSONArray.of(JSONObject.of("leftField", "name", "rightField", "name")));

        JSONObject result = run(params, model);
        assertTrue(result.getJSONArray("matched").isEmpty());
        assertEquals(0, result.getJSONObject("summary").getIntValue("matchedPairs"));
    }

    @Test
    void nonGovernanceContactDedupBlocksByPhoneThenScores() throws Exception {
        // 非治理场景：通讯录去重。先按电话阻断，再按姓名+电话精比较，命中交人工确认。
        BizModel model = new BizModel();
        model.putDataSet("contacts", JSONArray.of(
            JSONObject.of("id", 1, "name", "张三", "phone", "13800"),
            JSONObject.of("id", 2, "name", "张三", "phone", "13800"),
            JSONObject.of("id", 3, "name", "李四", "phone", "13900")));
        JSONObject params = new JSONObject();
        params.put("leftData", JSONObject.of("__type__", "variable", "value", "contacts"));
        params.put("rightData", JSONObject.of("__type__", "variable", "value", "contacts"));
        params.put("matchFields", JSONArray.of(
            JSONObject.of("leftField", "name", "rightField", "name", "algorithm", "levenshtein", "weight", 1),
            JSONObject.of("leftField", "phone", "rightField", "phone", "weight", 2)));
        params.put("blockingFields", JSONArray.of(JSONObject.of("leftField", "phone", "rightField", "phone")));
        params.put("dedupeMode", true);
        params.put("threshold", 0.6);

        JSONObject result = run(params, model);
        assertTrue(result.getJSONObject("summary").getBooleanValue("blockingUsed"), "应启用电话阻断");
        assertEquals(1, result.getJSONArray("matched").size(), "仅同电话的 (1,2) 命中，3 因电话不同被阻断排除");
    }

    @Test
    void nonGovernanceSkuCandidateMatch() throws Exception {
        // 非治理场景：商品 SKU 跨系统候选匹配，交人工确认后再落主数据表。
        BizModel model = new BizModel();
        model.putDataSet("order", JSONArray.of(JSONObject.of("sku", "ABC-PRO", "cat", "phone")));
        model.putDataSet("master", JSONArray.of(JSONObject.of("sku", "ABC", "cat", "phone")));
        JSONObject params = new JSONObject();
        params.put("leftData", JSONObject.of("__type__", "variable", "value", "order"));
        params.put("rightData", JSONObject.of("__type__", "variable", "value", "master"));
        params.put("matchFields", JSONArray.of(
            JSONObject.of("leftField", "sku", "rightField", "sku", "algorithm", "contains", "weight", 1),
            JSONObject.of("leftField", "cat", "rightField", "cat", "weight", 1)));
        params.put("threshold", 0.5);

        JSONArray matched = run(params, model).getJSONArray("matched");
        assertEquals(1, matched.size(), "SKU 包含且分类相同应产出候选");
    }

    // ---- 辅助 ----

    private JSONObject baseParams() {
        JSONObject params = new JSONObject();
        params.put("leftData", JSONObject.of("__type__", "variable", "value", "left"));
        params.put("rightData", JSONObject.of("__type__", "variable", "value", "right"));
        return params;
    }

    private JSONObject run(JSONObject params, BizModel model) throws Exception {
        ResponseData rd = new RecordMatchOperation(ddeMessageSource())
            .runOpt(model, node(params), context());
        assertEquals(ResponseData.RESULT_OK, rd.getCode(), () -> "期望成功: " + rd.getMessage());
        return (JSONObject) model.getDataSet("recordMatch-node");
    }

    /** 期望算子拒绝（返回错误码或抛异常，如 maxCandidatePairs 超限）。 */
    private boolean rejects(Consumer<JSONObject> paramsCustomizer) {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(JSONObject.of("id", "L1", "name", "a")));
        model.putDataSet("right", JSONArray.of(JSONObject.of("id", "R1", "name", "a")));
        JSONObject params = baseParams();
        paramsCustomizer.accept(params);
        if (!params.containsKey("matchFields")) {
            params.put("matchFields", JSONArray.of(JSONObject.of("leftField", "name", "rightField", "name")));
        }
        try {
            ResponseData rd = new RecordMatchOperation(ddeMessageSource()).runOpt(model, node(params), context());
            return rd.getCode() != ResponseData.RESULT_OK;
        } catch (Exception e) {
            return true;
        }
    }

    private static DataOptContext context() {
        return new DataOptContext(Locale.CHINA);
    }

    private static OptNode node(JSONObject callParams) {
        JSONObject node = new JSONObject();
        node.put("id", "recordMatch-node");
        node.put("type", "recordMatch");
        node.put("name", "recordMatch");
        node.put("exceptionAsError", true);
        node.put("callParams", callParams);
        return new OptNode(node);
    }

    private static MessageSource ddeMessageSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/dde");
        source.setDefaultEncoding("UTF-8");
        return source;
    }
}
