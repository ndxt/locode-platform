package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

public class DebugTC202RangeTest extends BizOptFlowTestBase {

    @Test
    public void debugTC202Range() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc202_range.json");
        DataOptContext context = createContext();

        try {
            DataOptResult result = bizOptFlow.run(apiInfo, context);

            System.out.println("\n========== TC-202 Range Loop Debug ==========");
            System.out.println("【返回类型】");
            System.out.println("  返回类型值: " + result.getResultType());
            System.out.println("  RETURN_OPT_DATA = 0");
            System.out.println("  RETURN_CODE_AND_MESSAGE = 1");
            System.out.println("  RETURN_DATA_AS_RAW = 2");
            System.out.println("  RETURN_FILE_STREAM = 3");

            System.out.println("\n【返回数据】");
            Object resultData = result.getResultData();
            System.out.println("  数据类型: " + (resultData == null ? "null" : resultData.getClass().getName()));
            System.out.println("  JSON 格式: " + JSON.toJSONString(resultData));

            System.out.println("\n【错误信息】");
            System.out.println("  是否有错误: " + result.hasErrors());
            if (result.hasErrors()) {
                System.out.println("  错误详情: " + result.getLastError());
                if (result.getLastError() != null) {
                    System.out.println("  错误消息: " + result.getLastError().getMessage());
                }
            }
        } catch (Exception e) {
            System.out.println("\n========== TC-202 Range Loop Exception ==========");
            System.out.println("【异常信息】");
            System.out.println("  异常类型: " + e.getClass().getName());
            System.out.println("  异常消息: " + e.getMessage());
            System.out.println("  异常原因: " + e.getCause());
            if (e instanceof com.centit.support.common.ObjectException) {
                com.centit.support.common.ObjectException oe = (com.centit.support.common.ObjectException) e;
                System.out.println("  异常代码: " + oe.getExceptionCode());
            }
            System.out.println("  堆栈跟踪:");
            e.printStackTrace();
        }

        System.out.println("=====================================\n");
    }
}
