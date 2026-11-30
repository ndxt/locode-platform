package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.*;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.dde.utils.*;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.Map;
import java.util.Set;

@Service("runSqlOperation")
public class RunSqlOperation implements BizOperation {
    // v2 节点输出统一为 affectedRows/sql/parameters；SQL 错误继续抛给现有执行器处理。
    public static final String ALGORITHM_VERSION = "sql-run-v2";

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private MessageSource messageSource;

    @Autowired
    private DataScopePowerManager dataScopePowerManager;

    /**
     * type: sqlRun
     * 运行 sql 语句。底层走 JDBC 的 PreparedStatement.executeUpdate()，因此除 DML（insert、update、
     * delete、merge）和存储过程外，**也可以执行 DDL**（create、alter、drop、truncate 等建表 / 改结构语句）。
     * 注意：
     * 1) DDL 不返回受影响行数，executeUpdate() 恒返回 0；
     * 2) 多数数据库（MySQL、Oracle 等）执行 DDL 会触发隐式 COMMIT，可能提前提交当前事务、影响回滚语义；
     * 3) isBatch = false 时仍要求 runParams 非空（可配合 isAppendRequestParams = true 注入请求参数），
     *    DDL 无参数占位符时传一个非空对象即可通过校验。
     * databaseId : "数据库资源ID",
     * runSql : "SQL 语句，字符串, 当 isBatch = false 这个可以是 参数驱动sql",
     * isBatch: "true|false, 是否是批量数据",
     * isAppendRequestParams: "true|false, 是否添加请求参数 isBatch = false，只有不是批量时有效",
     * runParamTypes: optional static named-parameter map; only CLOB is supported.
     * runParams:{ // 可以是数组 isBatch = true ，也可以是对象 isBatch = false
     *}，
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        dataOptContext.recordCurrentTruncated(false);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String databaseCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"databaseId",  null);
        String runSql = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "runSql", null);
        if(StringUtils.isBlank(databaseCode) || StringUtils.isBlank(runSql)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"databaseId or runSql"}, dataOptContext.getLocale()));
        }
        Set<String> clobParameters = SqlRunParameterBinding.readClobParameters(
                bizOptNode.getCallParams(), messageSource, dataOptContext.getLocale());
        DataService databaseInfo = metaDataCache.getDataService(databaseCode);
        if (databaseInfo == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.database_not_found",
                            new String[]{databaseCode}, dataOptContext.getLocale()));
        }
        // 数据范围按语句类型分派：SELECT/UPDATE/DELETE/WITH 注入行级过滤（fail-close）；
        // INSERT/DDL/存储过程不做行权限；MERGE 语义复杂（无法用锚点可靠表达）直接拒绝
        DataScopePowerUtil.ResolvedDataScope scope = DataScopePowerUtil.resolveSqlDataScope(
                dataScopePowerManager, null, dataOptContext);
        if (scope != null) {
            String statementType = SqlStatementAnalyzer.analyze(runSql).getStatementType();
            if (SqlAnalysisResult.TYPE_MERGE.equals(statementType) && !scope.grant().unrestricted()) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_PRECONDITION_FAILED,
                        "sqlRun 不支持在启用数据范围的 API 上执行 MERGE 语句，请改用 insert/update 或关闭该 API 的数据范围");
            }
            if (!isRowScopeStatement(statementType)) {
                scope = null;
            }
        }
        if(OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isBatch", false)) {
            JSONArray queryParams = OptNodeParamUtil.getArrayParam(bizOptNode, varTrans, "runParams");
            if(queryParams==null || queryParams.isEmpty()){
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new String[]{"runParams"}, dataOptContext.getLocale()));
            }
            dataOptContext.recordCurrentInputCount(queryParams.size());
            dataOptContext.checkInputRows(queryParams.size());
            dataOptContext.checkOutputRows(1);
            dataOptContext.checkOutputForPublication(runSql, 1);
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
            dataOptContext.checkExecutionAllowed();
            // 批量场景：循环内快照式注入，避免变量累积与重复 DB 查询。
            // SQL 文本相同的行复用同一条 PreparedStatement；行间文本变化（如集合参数
            // in 展开占位符数量不同）时重新 prepare，避免参数绑定到不一致的语句上
            int count = 0;
            JSONArray executedSql = new JSONArray();
            JSONArray boundParams = new JSONArray();
            PreparedStatement statement = null;
            String preparedSql = null;
            try {
                for(Object object : queryParams){
                    dataOptContext.checkExecutionAllowed();
                    Map<String, Object> rowParamsMap = CollectionsOpt.objectToMap(object);
                    QueryAndNamedParams rowQap = scope != null
                            ? DataScopePowerUtil.translateSqlWithResolvedScope(scope, runSql, rowParamsMap)
                            : ParamsDrivenSQL.translateQuery(runSql, rowParamsMap);
                    // 注入参数不可被调用方参数覆盖，同名不同值直接拒绝
                    Map<String, Object> rowMerged = DataScopePowerUtil.mergeTranslatedParams(rowQap, rowParamsMap);
                    SqlRunParameterBinding binding = SqlRunParameterBinding.prepare(
                            new QueryAndNamedParams(rowQap.getQuery(), rowMerged), clobParameters,
                            messageSource, dataOptContext.getLocale());
                    QueryAndParams rowParams = binding.query();
                    if (statement == null || !rowParams.getQuery().equals(preparedSql)) {
                        if (statement != null) {
                            statement.close();
                        }
                        statement = conn.prepareStatement(rowParams.getQuery());
                        DdeJdbcTimeouts.apply(statement, dataOptContext);
                        preparedSql = rowParams.getQuery();
                    }
                    try (var readers = binding.bind(statement, DBType.mapDBType(databaseInfo.getDatabaseUrl()))) {
                        executedSql.add(rowParams.getQuery());
                        boundParams.add(rowParams.getParams());
                        dataOptContext.checkOutputForPublication(
                                JSONObject.of("affectedRows", count, "sql", executedSql, "parameters", boundParams), 1);
                        count += statement.executeUpdate();
                    }
                }
            } finally {
                if (statement != null) {
                    statement.close();
                }
            }
            JSONObject result = JSONObject.of("affectedRows", count, "sql", executedSql, "parameters", boundParams);
            dataOptContext.checkOutputForPublication(result, 1);
            bizModel.putDataSet(bizOptNode.getId(), result);
            return BizOptUtil.createResponseSuccessData(count);
        } else {
            Map<String, Object> queryParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "runParams");
            if (OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isAppendRequestParams", false)) {
                Object requestParams = bizModel.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
                queryParams = CollectionsOpt.unionTwoMap(queryParams, CollectionsOpt.objectToMap(requestParams));
            }
            if(queryParams==null || queryParams.isEmpty()){
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new String[]{"runParams"}, dataOptContext.getLocale()));
            }
            dataOptContext.recordCurrentInputCount(1);
            dataOptContext.checkInputRows(1);
            dataOptContext.checkOutputRows(1);
            QueryAndNamedParams qap = scope != null
                    ? DataScopePowerUtil.translateSqlWithResolvedScope(scope, runSql, queryParams)
                    : ParamsDrivenSQL.translateQuery(runSql, queryParams);
            // 注入参数不可被调用方参数覆盖，同名不同值直接拒绝
            Map<String, Object> executeParams = DataScopePowerUtil.mergeTranslatedParams(qap, queryParams);
            QueryAndNamedParams executeQap = new QueryAndNamedParams(qap.getQuery(), executeParams);
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
            SqlRunParameterBinding binding = SqlRunParameterBinding.prepare(
                    executeQap, clobParameters, messageSource, dataOptContext.getLocale());
            QueryAndParams q = binding.query();
            JSONObject result = JSONObject.of("affectedRows", 0, "sql", q.getQuery(), "parameters", q.getParams());
            dataOptContext.checkOutputForPublication(result, 1);
            int count;
            try (java.sql.PreparedStatement statement = conn.prepareStatement(q.getQuery())) {
                DdeJdbcTimeouts.apply(statement, dataOptContext);
                try (var readers = binding.bind(statement, DBType.mapDBType(databaseInfo.getDatabaseUrl()))) {
                    dataOptContext.checkExecutionAllowed();
                    count = statement.executeUpdate();
                }
            }
            result.put("affectedRows", count);
            dataOptContext.checkOutputForPublication(result, 1);
            bizModel.putDataSet(bizOptNode.getId(), result);
            return BizOptUtil.createResponseSuccessData(count);
        }
    }

    /**
     * 这些语句类型支持通过 {required 表:别名} 锚点注入行级过滤，启用数据范围时必须书写锚点。
     */
    private static boolean isRowScopeStatement(String statementType) {
        return SqlAnalysisResult.TYPE_SELECT.equals(statementType)
                || SqlAnalysisResult.TYPE_UPDATE.equals(statementType)
                || SqlAnalysisResult.TYPE_DELETE.equals(statementType)
                || SqlAnalysisResult.TYPE_WITH.equals(statementType);
    }
}
