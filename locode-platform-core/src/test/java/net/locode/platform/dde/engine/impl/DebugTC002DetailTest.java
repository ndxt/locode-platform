package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

public class DebugTC002DetailTest extends BizOptFlowTestBase {

    @Test
    public void debugTC002Detail() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc002_single_definedata.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        System.out.println("\n========== TC-002 详细调试信息 ==========");
        System.out.println("【返回类型】");
        System.out.println("  返回类型值: " + result.getResultType());
        System.out.println("  RETURN_OPT_DATA = 0");
        System.out.println("  RETURN_CODE_AND_MESSAGE = 1");
        System.out.println("  RETURN_DATA_AS_RAW = 2");
        System.out.println("  RETURN_FILE_STREAM = 3");

        System.out.println("\n【返回数据】");
        Object resultData = result.getResultData();
        System.out.println("  数据类型: " + (resultData == null ? "null" : resultData.getClass().getName()));
        System.out.println("  是否为 List: " + (resultData instanceof java.util.List));
        System.out.println("  是否为 Map: " + (resultData instanceof java.util.Map));
        System.out.println("  JSON 格式: " + JSON.toJSONString(resultData));

        System.out.println("\n【期望 vs 实际】");
        System.out.println("  期望返回类型: RETURN_DATA_AS_RAW (2)");
        System.out.println("  实际返回类型: " + (result.getResultType() == 0 ? "RETURN_OPT_DATA (0)" :
                                                result.getResultType() == 2 ? "RETURN_DATA_AS_RAW (2)" :
                                                "其他 (" + result.getResultType() + ")"));

        System.out.println("\n  期望数据类型: List");
        System.out.println("  实际数据类型: " + (resultData instanceof java.util.List ? "List" :
                                              resultData instanceof java.util.Map ? "Map" :
                                              resultData.getClass().getSimpleName()));

        System.out.println("\n  期望数据结构: [{\"id\":1,\"name\":\"Alice\"},{\"id\":2,\"name\":\"Bob\"}]");
        System.out.println("  实际数据结构: " + JSON.toJSONString(resultData));

        System.out.println("\n【错误信息】");
        System.out.println("  是否有错误: " + result.hasErrors());
        if (result.hasErrors()) {
            System.out.println("  错误详情: " + result.getLastError());
        }

        System.out.println("=====================================\n");
    }
}
