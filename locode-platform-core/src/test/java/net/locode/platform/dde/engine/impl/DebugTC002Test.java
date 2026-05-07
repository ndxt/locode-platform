package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

/**
 * 调试 TC-002 - 查看实际返回结果
 */
public class DebugTC002Test extends BizOptFlowTestBase {

    @Test
    public void debugTC002() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc002_single_definedata.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 打印调试信息
        System.out.println("\n========== TC-002 调试信息 ==========");
        System.out.println("返回类型: " + result.getResultType());
        System.out.println("返回类型名称: " + getResultTypeName(result.getResultType()));
        System.out.println("返回数据类型: " + (result.getResultData() == null ? "null" : result.getResultData().getClass().getName()));
        System.out.println("返回数据: " + JSON.toJSONString(result.getResultData()));
        System.out.println("是否为 List: " + (result.getResultData() instanceof java.util.List));
        System.out.println("是否有错误: " + result.hasErrors());
        System.out.println("=====================================\n");
    }

    private String getResultTypeName(int type) {
        switch (type) {
            case DataOptResult.RETURN_OPT_DATA:
                return "RETURN_OPT_DATA (0)";
            case DataOptResult.RETURN_CODE_AND_MESSAGE:
                return "RETURN_CODE_AND_MESSAGE (1)";
            case DataOptResult.RETURN_DATA_AS_RAW:
                return "RETURN_DATA_AS_RAW (2)";
            case DataOptResult.RETURN_FILE_STREAM:
                return "RETURN_FILE_STREAM (3)";
            default:
                return "UNKNOWN (" + type + ")";
        }
    }
}
