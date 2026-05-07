package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

public class DebugTC202Test extends BizOptFlowTestBase {

    @Test
    public void debugTC202() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc202_range.json");
        DataOptContext context = createContext();

        try {
            DataOptResult result = bizOptFlow.run(apiInfo, context);

            System.out.println("\n========== TC-202 调试信息 ==========");
            System.out.println("返回类型: " + result.getResultType());
            System.out.println("返回数据类型: " + (result.getResultData() == null ? "null" : result.getResultData().getClass().getName()));
            System.out.println("返回数据: " + JSON.toJSONString(result.getResultData()));
            System.out.println("是否有错误: " + result.hasErrors());
            System.out.println("=====================================\n");
        } catch (Exception e) {
            System.out.println("\n========== TC-202 异常信息 ==========");
            System.out.println("异常类型: " + e.getClass().getName());
            System.out.println("异常消息: " + e.getMessage());
            e.printStackTrace();
            System.out.println("=====================================\n");
            throw e;
        }
    }
}
