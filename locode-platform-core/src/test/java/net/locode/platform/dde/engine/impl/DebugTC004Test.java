package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

public class DebugTC004Test extends BizOptFlowTestBase {

    @Test
    public void debugTC004() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc004_param_dependency.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        System.out.println("\n========== TC-004 调试信息 ==========");
        System.out.println("返回类型: " + result.getResultType());
        System.out.println("返回数据类型: " + (result.getResultData() == null ? "null" : result.getResultData().getClass().getName()));
        System.out.println("返回数据: " + JSON.toJSONString(result.getResultData()));
        System.out.println("是否为 List: " + (result.getResultData() instanceof java.util.List));
        System.out.println("是否为 Map: " + (result.getResultData() instanceof java.util.Map));
        System.out.println("是否有错误: " + result.hasErrors());

        // 如果返回的是 Map，打印其内容
        if (result.getResultData() instanceof java.util.Map) {
            java.util.Map<?, ?> map = (java.util.Map<?, ?>) result.getResultData();
            System.out.println("Map 内容:");
            for (java.util.Map.Entry<?, ?> entry : map.entrySet()) {
                System.out.println("  " + entry.getKey() + ": " + JSON.toJSONString(entry.getValue()));
            }
        }
        System.out.println("=====================================\n");
    }
}

