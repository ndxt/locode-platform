package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

public class DebugTC202DetailTest extends BizOptFlowTestBase {

    @Test
    public void debugTC202Detail() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc202_range.json");
        DataOptContext context = createContext();

        System.out.println("\n========== TC-202 Range Loop 详细调试 ==========");
        System.out.println("【流程配置】");
        System.out.println("  流程 ID: " + apiInfo.getOptApiId());
        System.out.println("  流程名称: " + apiInfo.getOptName());
        System.out.println("  流程定义: " + JSON.toJSONString(apiInfo.getDataOptDescJson()));

        try {
            DataOptResult result = bizOptFlow.run(apiInfo, context);

            System.out.println("\n【执行结果】");
            System.out.println("  返回类型: " + result.getResultType());
            System.out.println("  是否有错误: " + result.hasErrors());
            System.out.println("  返回数据: " + JSON.toJSONString(result.getResultData()));

        } catch (Exception e) {
            System.out.println("\n【异常信息】");
            System.out.println("  异常类型: " + e.getClass().getSimpleName());
            System.out.println("  异常消息: " + e.getMessage());
            System.out.println("  异常代码: " + (e instanceof com.centit.support.common.ObjectException ?
                ((com.centit.support.common.ObjectException)e).getExceptionCode() : "N/A"));

            System.out.println("\n【堆栈跟踪】");
            StackTraceElement[] stackTrace = e.getStackTrace();
            for (int i = 0; i < Math.min(5, stackTrace.length); i++) {
                StackTraceElement element = stackTrace[i];
                System.out.println("  " + (i+1) + ". " + element.getClassName() + "." +
                    element.getMethodName() + ":" + element.getLineNumber());
            }

            // 查找根本原因
            Throwable cause = e.getCause();
            if (cause != null) {
                System.out.println("\n【根本原因】");
                System.out.println("  原因类型: " + cause.getClass().getSimpleName());
                System.out.println("  原因消息: " + cause.getMessage());
            }
        }

        System.out.println("\n=====================================\n");
    }
}
