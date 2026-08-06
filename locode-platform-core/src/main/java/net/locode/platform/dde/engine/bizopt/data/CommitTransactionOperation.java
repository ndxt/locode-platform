package net.locode.platform.dde.engine.bizopt.data;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionOutcome;
import net.locode.platform.resource.transaction.TransactionOutcomeException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;


@Service("commitTransactionOperation")
public class CommitTransactionOperation implements BizOperation {

    @Autowired
    private MetaDataCache metaDataCache;

    /**
     * type: commit
     * 事务操作： 提交操作、回滚操作
     * optType : "commit ｜ rollback",
     * databaseType: "all ｜ list",
     * databaseCodes:{ //可以是多个数据库 代码
     *}，
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"optType",  "commit");
        String databaseType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "databaseType", "list");

        if("rollback".equalsIgnoreCase(optType)){
            if ("all".equals(databaseType)) {//默认提交当前线程所有事物
                if (!AbstractSourceConnectThreadHolder.hasActiveResources()) {
                    throw noActiveOutcome("rollback");
                }
                AbstractSourceConnectThreadHolder.rollbackAll();
                return BizOptUtil.createResponseSuccessData(1);
            }
            List<String> databaseCodeArray = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "databaseCodes");
            assert databaseCodeArray != null;
            List<String> success = new ArrayList<>();
            List<String> failed = new ArrayList<>();
            List<String> attempted = new ArrayList<>(databaseCodeArray);
            List<String> inDoubt = new ArrayList<>();
            List<SQLException> failures = new ArrayList<>();
            for (String databaseCode : databaseCodeArray) {//回滚选中库的事物
                try {
                    DataService sourceInfo = metaDataCache.getDataService(databaseCode);
                    if (!AbstractSourceConnectThreadHolder.hasActiveResource(sourceInfo)) {
                        failed.add(databaseCode + "(no-active-transaction)");
                        failures.add(asSqlException(databaseCode,
                            new IllegalStateException("没有活动事务连接")));
                        continue;
                    }
                    AbstractSourceConnectThreadHolder.rollback(sourceInfo);
                    success.add(databaseCode);
                } catch (Exception e) {
                    failed.add(databaseCode + "(" + e.getMessage() + ")");
                    failures.add(asSqlException(databaseCode, e));
                }
            }
            if (!failures.isEmpty()) {
                throw transactionSegmentException("回滚", attempted, success, failed, inDoubt, failures);
            }
            return BizOptUtil.createResponseSuccessData(databaseCodeArray.size());
        } else {
            if ("all".equals(databaseType)) {//默认提交当前线程所有事物
                if (!AbstractSourceConnectThreadHolder.hasActiveResources()) {
                    throw noActiveOutcome("commit");
                }
                AbstractSourceConnectThreadHolder.commitAll();
                return BizOptUtil.createResponseSuccessData(1);
            }
            List<String> databaseCodeArray = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "databaseCodes");
            assert databaseCodeArray != null;
            List<String> success = new ArrayList<>();
            List<String> failed = new ArrayList<>();
            List<String> attempted = new ArrayList<>(databaseCodeArray);
            List<String> inDoubt = new ArrayList<>();
            List<SQLException> failures = new ArrayList<>();
            for (String databaseCode : databaseCodeArray) {//提交选中库的事务
                try {
                    DataService sourceInfo = metaDataCache.getDataService(databaseCode);
                    if (!AbstractSourceConnectThreadHolder.hasActiveResource(sourceInfo)) {
                        failed.add(databaseCode + "(no-active-transaction)");
                        failures.add(asSqlException(databaseCode,
                            new IllegalStateException("没有活动事务连接")));
                        continue;
                    }
                    AbstractSourceConnectThreadHolder.commit(sourceInfo);
                    success.add(databaseCode);
                } catch (Exception e) {
                    failed.add(databaseCode + "(" + e.getMessage() + ")");
                    inDoubt.add(databaseCode + "(" + (e.getMessage() == null
                        ? "commit failed" : e.getMessage()) + ")");
                    failures.add(asSqlException(databaseCode, e));
                }
            }
            if (!failures.isEmpty()) {
                throw transactionSegmentException("提交", attempted, success, failed, inDoubt, failures);
            }
            return BizOptUtil.createResponseSuccessData(databaseCodeArray.size());
        }
    }

    private static TransactionOutcomeException transactionSegmentException(String operation,
                                                                           List<String> attempted,
                                                                           List<String> success,
                                                                           List<String> failed,
                                                                           List<String> inDoubt,
                                                                           List<SQLException> failures) {
        boolean noActive = success.isEmpty() && !failed.isEmpty()
            && failed.stream().allMatch(resource -> resource.contains("no-active-transaction"));
        String status = noActive ? "NO_ACTIVE_TRANSACTION" : success.isEmpty()
            ? operation.equals("提交") ? "COMMIT_FAILED" : "ROLLBACK_FAILED"
            : operation.equals("提交") ? "PARTIALLY_COMMITTED" : "PARTIALLY_ROLLED_BACK";
        TransactionOutcomeException result = new TransactionOutcomeException(
            new TransactionOutcome(operation.equals("提交") ? "commit" : "rollback", status,
                attempted, operation.equals("提交") ? success : List.of(),
                operation.equals("回滚") ? success : List.of(), failed, inDoubt, List.of()));
        for (SQLException failure : failures) {
            result.addSuppressed(failure);
        }
        return result;
    }

    private static SQLException asSqlException(String databaseCode, Exception cause) {
        return new SQLException("事务分段操作失败，resource=" + databaseCode, cause);
    }

    private static TransactionOutcomeException noActiveOutcome(String operation) {
        return new TransactionOutcomeException(new TransactionOutcome(operation,
            "NO_ACTIVE_TRANSACTION", List.of(), List.of(), List.of(), List.of(), List.of(), List.of()));
    }
}
