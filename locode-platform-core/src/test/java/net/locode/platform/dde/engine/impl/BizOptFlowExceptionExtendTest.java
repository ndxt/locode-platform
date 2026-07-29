package net.locode.platform.dde.engine.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.resource.transaction.TransactionScopeMetrics;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-504~505: 异常处理扩展测试
 */
public class BizOptFlowExceptionExtendTest extends BizOptFlowTestBase {

    @Override
    @BeforeEach
    public void setUp() {
        super.setUp();
        bizOptFlow.registerOperation("failOp", (BizModel bizModel, net.locode.platform.dde.model.OptNode bizOptNode, DataOptContext dataOptContext) -> {
            throw new RuntimeException("test intentional failure");
        });
    }

    /**
     * TC-504: exitWhenError=true - 节点出错时立即停止
     * 预期：fail1 出错后 data2 不执行，流程中断并抛出异常
     */
    @Test
    public void testTC504_ExitWhenErrorTrue() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc504_exit_when_error.json");
        apiInfo.setExitWhenError(true);
        DataOptContext context = createContext();

        ObjectException exception = assertThrows(ObjectException.class, () -> {
            bizOptFlow.run(apiInfo, context);
        }, "exitWhenError=true 时节点出错应抛出异常");

        DataOptResult result = exception.getObjectData() instanceof DataOptResult
            ? (DataOptResult) exception.getObjectData()
            : null;
    }

    /**
     * TC-505: exitWhenError=false - 节点出错时继续执行
     * 预期：fail1 出错但流程继续，data2 执行，最终结果有错误记录
     */
    @Test
    public void testTC505_ExitWhenErrorFalse() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc504_exit_when_error.json");
        apiInfo.setExitWhenError(false);
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertTrue(result.hasErrors(), "流程应该有错误记录");
        assertTrue(result.errorCount() >= 1, "至少有一个错误");
    }

    @Test
    public void testTransactionPolicyRollbackOnErrorWithExitWhenErrorFalse() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc504_exit_when_error.json");
        apiInfo.setExitWhenError(false);
        apiInfo.setExtProps(JSONObject.of("transactionErrorPolicy", "rollbackOnError"));
        DataOptContext context = createContext();
        TransactionScopeMetrics.Snapshot before = TransactionScopeMetrics.snapshot();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertTrue(result.hasErrors(), "流程错误仍应返回给调用方");
        TransactionScopeMetrics.Snapshot after = TransactionScopeMetrics.snapshot();
        assertTrue(after.rolledBack() > before.rolledBack(), "rollbackOnError 应回滚 scope");
    }

    @Test
    public void testUnknownTransactionPolicyKeepsCommitPartialCompatibility() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc504_exit_when_error.json");
        apiInfo.setExitWhenError(false);
        apiInfo.setExtProps(JSONObject.of("transactionErrorPolicy", "unsupported"));
        DataOptContext context = createContext();
        TransactionScopeMetrics.Snapshot before = TransactionScopeMetrics.snapshot();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertTrue(result.hasErrors());
        TransactionScopeMetrics.Snapshot after = TransactionScopeMetrics.snapshot();
        assertTrue(after.committed() > before.committed(), "未知策略应回退到兼容的部分提交策略");
    }
}
