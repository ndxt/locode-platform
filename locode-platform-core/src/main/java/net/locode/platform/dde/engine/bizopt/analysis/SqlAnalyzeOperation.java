package net.locode.platform.dde.engine.bizopt.analysis;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.SqlAnalysisResult;
import com.centit.support.database.utils.SqlStatementAnalyzer;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.utils.*;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.Map;


@Service("sqlAnalyzeOperation")
public class SqlAnalyzeOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "sql-analyze-v1";

    /** SQL 文本大小硬上限（256KB），防止超大文本拖慢纯计算解析 */
    private static final int MAX_SQL_TEXT_LENGTH = 256 * 1024;

    private final MessageSource messageSource;

    public SqlAnalyzeOperation(MessageSource messageSource) {
        this.messageSource = messageSource;
    }

    /**
     * type: sqlAnalyze
     * 对 SQL 文本做纯计算的语义/引用分析，支持参数驱动 SQL 的增强语法（方法一 {table:alias} 外置过滤占位符、
     * 方法二 [...] 内置条件块）。不开启数据库连接，不执行 SQL。
     * sql : "待分析的 SQL 文本，字符串，必填；可以是普通 SQL 或参数驱动 SQL",
     * dialect : "可选，方言提示（mysql/postgresql/oracle 等），当前用于结果标注；解析器保持通用语义，不据此执行 SQL",
     * defaultSchema : "可选，默认 schema 标注；不拼接进 SQL，不改变原文解析结果",
     * sampleParams : "可选，示例参数 Map；提供时额外输出按这些参数翻译后的实际 SQL（translatedSampleSql），用于预览；不提供则只做全展开静态分析",
     * expandOnly : "true|false, 可选，默认 false；为 true 时只返回增强语法全展开后的 SQL（resolvedSql），不做语句类型/表/列等结构分析",
     * 节点数据集输出结构化分析结果（statementType/sourceTables/targetTables/columns/conditionColumns/aggregates/
     * parameters/paramDrivenElements/resolvedSql/warnings）；不可解析处写入 warnings，不伪造血缘。
     * 日志只记录脱敏后的 SQL 和参数名，不记录 SQL 参数原值或敏感片段。
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String sql = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "sql", null);
        if (StringUtils.isBlank(sql)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"sql"}, dataOptContext.getLocale()));
        }
        if (sql.length() > MAX_SQL_TEXT_LENGTH) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                "sqlAnalyze 的 SQL 文本超过上限(" + MAX_SQL_TEXT_LENGTH + " 字符)");
        }
        String dialect = StringUtils.trimToNull(
            OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "dialect", null));
        String defaultSchema = StringUtils.trimToNull(
            OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "defaultSchema", null));
        boolean expandOnly = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "expandOnly", false);
        Map<String, Object> sampleParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "sampleParams");

        JSONObject result;
        if (expandOnly) {
            SqlAnalysisResult expanded = SqlStatementAnalyzer.expandParamsDrivenSql(sql);
            result = toExpandOnlyJson(expanded);
        } else {
            SqlAnalysisResult analysis = SqlStatementAnalyzer.analyze(sql);
            result = toAnalysisJson(analysis);
        }
        result.put("dialect", dialect);
        result.put("defaultSchema", defaultSchema);

        // 可选：提供示例参数时，额外输出按参数翻译后的实际 SQL，便于预览参数驱动 SQL 的运行形态
        if (sampleParams != null && !sampleParams.isEmpty()) {
            appendTranslatedSample(result, sql, sampleParams);
        }

        dataOptContext.checkOutputRows(1);
        dataOptContext.checkOutputForPublication(result, 1);
        bizModel.putDataSet(bizOptNode.getId(), result);

        // logLevel 未配置时为 null（如单元测试直接构造的上下文），需显式判空，避免 int == Integer 拆箱 NPE。
        Integer contextLogLevel = dataOptContext.getLogLevel();
        if (ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType())
            || (contextLogLevel != null && ConstantValue.LOGLEVEL_TYPE_DEBUG == contextLogLevel)
            || (contextLogLevel != null && ConstantValue.LOGLEVEL_TYPE_INFO == contextLogLevel
            && ConstantValue.LOGLEVEL_TYPE_DEBUG == bizOptNode.getLogLevel())) {
            CallApiLogDetail detailLog = BizOptUtil.createLogDetail(bizOptNode, dataOptContext);
            detailLog.setLogInfo("sql=" + SensitiveDataRedactor.redactSql(sql)
                + ", statementType=" + result.get("statementType")
                + ", paramCount=" + (result.getJSONArray("parameters") == null ? 0 : result.getJSONArray("parameters").size()));
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

    private static JSONObject toExpandOnlyJson(SqlAnalysisResult expanded) {
        JSONObject result = new JSONObject();
        result.put("parseSuccess", expanded.isParseSuccess());
        result.put("resolvedSql", expanded.getResolvedSql());
        result.put("parameters", expanded.getParameters());
        result.put("paramDrivenElements", toElementsJson(expanded.getParamDrivenElements()));
        result.put("warnings", expanded.getWarnings());
        return result;
    }

    private static JSONObject toAnalysisJson(SqlAnalysisResult analysis) {
        JSONObject result = new JSONObject();
        result.put("parseSuccess", analysis.isParseSuccess());
        result.put("statementType", analysis.getStatementType());
        result.put("subType", analysis.getSubType());

        JSONArray sourceTables = new JSONArray();
        for (SqlAnalysisResult.TableRef t : analysis.getSourceTables()) {
            JSONObject to = new JSONObject();
            to.put("name", t.getName());
            to.put("alias", t.getAlias());
            sourceTables.add(to);
        }
        result.put("sourceTables", sourceTables);
        result.put("targetTables", analysis.getTargetTables());

        JSONArray columns = new JSONArray();
        for (SqlAnalysisResult.ColumnRef c : analysis.getColumns()) {
            JSONObject co = new JSONObject();
            co.put("name", c.getName());
            co.put("alias", c.getAlias());
            co.put("expression", c.getExpression());
            columns.add(co);
        }
        result.put("columns", columns);

        result.put("conditionColumns", analysis.getConditionColumns());
        result.put("aggregates", analysis.getAggregates());
        result.put("parameters", analysis.getParameters());
        result.put("paramDrivenElements", toElementsJson(analysis.getParamDrivenElements()));
        result.put("resolvedSql", analysis.getResolvedSql());
        result.put("warnings", analysis.getWarnings());
        return result;
    }

    private static JSONArray toElementsJson(java.util.List<SqlAnalysisResult.ParamDrivenElement> elements) {
        JSONArray arr = new JSONArray();
        for (SqlAnalysisResult.ParamDrivenElement e : elements) {
            JSONObject eo = new JSONObject();
            eo.put("type", e.getType());
            eo.put("raw", e.getRaw());
            eo.put("tableAlias", e.getTableAlias());
            eo.put("required", e.isRequired());
            eo.put("referencedParams", e.getReferencedParams());
            eo.put("statementFragment", e.getStatementFragment());
            arr.add(eo);
        }
        return arr;
    }

    private static void appendTranslatedSample(JSONObject result, String sql, Map<String, Object> sampleParams) {
        try {
            QueryAndNamedParams translated = ParamsDrivenSQL.translateQuery(sql, sampleParams);
            result.put("translatedSampleSql", translated.getQuery());
            result.put("translatedSampleParamNames", translated.getParams() == null ? null : translated.getParams().keySet());
        } catch (Exception e) {
            // 示例参数翻译失败不影响主分析结果，仅记录原因
            result.put("translatedSampleError", e.getMessage());
        }
    }
}
