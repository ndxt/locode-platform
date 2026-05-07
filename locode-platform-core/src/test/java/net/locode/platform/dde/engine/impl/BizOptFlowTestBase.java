package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOptFlow;
import net.locode.platform.dde.engine.bizopt.logic.*;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.context.MessageSource;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Locale;

/**
 * BizOptFlow 测试基类
 * 提供公共的测试基础设施：引擎初始化、操作注册、JSON 加载
 */
public abstract class BizOptFlowTestBase {

    protected BizOptFlowImpl bizOptFlow;
    protected MessageSource messageSource;

    @BeforeEach
    public void setUp() {
        // 创建 MessageSource
        messageSource = createMessageSource();

        // 创建引擎实例
        bizOptFlow = new BizOptFlowImpl();

        // 注入 MessageSource 到 BizOptFlowImpl
        ReflectionTestUtils.setField(bizOptFlow, "messageSource", messageSource);

        // 手动调用 init() 方法（因为不在 Spring 容器中）
        bizOptFlow.init();

        // 手动注册操作（模拟 ALogicOperationRegister）
        registerOperations();
    }

    /**
     * 创建 MessageSource
     */
    private MessageSource createMessageSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/messages");
        source.setDefaultEncoding("UTF-8");
        return source;
    }

    /**
     * 注册所有操作类型
     */
    private void registerOperations() {
        // 注册 defineData（需要注入 MessageSource）
        DefineDataOperation defineDataOp = new DefineDataOperation();
        ReflectionTestUtils.setField(defineDataOp, "messageSource", messageSource);
        bizOptFlow.registerOperation("defineData", defineDataOp);

        // 注册其他无依赖的操作
        bizOptFlow.registerOperation("map", new MapDataOperation());
        bizOptFlow.registerOperation("filter", new FilterDataOperation());
        bizOptFlow.registerOperation("append", new AppendFieldOperation());
        bizOptFlow.registerOperation("desensitize", new DesensitizeOperation());
        bizOptFlow.registerOperation("assignment", new AssignmentOperation());
        bizOptFlow.registerOperation("stat", new StatisticOperation());
        bizOptFlow.registerOperation("interLine", new InterLineCalcOperation());
        bizOptFlow.registerOperation("crossTable", new CrossTableOperation());
        bizOptFlow.registerOperation("sort", new SortDataOperation());
        bizOptFlow.registerOperation("sortAsTree", new SortAsTreeOperation());
        bizOptFlow.registerOperation("toTree", new ToTreeOperation());
        bizOptFlow.registerOperation("join", new JoinDataOperation());
        bizOptFlow.registerOperation("union", new UnionSetOperation());
        bizOptFlow.registerOperation("intersect", new IntersectSetOperation());
        bizOptFlow.registerOperation("minus", new MinusSetOperation());
        bizOptFlow.registerOperation("compare", new ObjectCompareOperation());
        bizOptFlow.registerOperation("script", new RunScriptOperation());
        bizOptFlow.registerOperation("encrypt", new EncryptOperation());
        bizOptFlow.registerOperation("decipher", new DecipherOperation());
    }

    /**
     * 从 JSON 文件加载流程定义
     * @param jsonFileName 文件名（相对于 src/test/resources/flows/）
     * @return OptApiInfo 对象
     */
    protected OptApiInfo loadFlowFromJson(String jsonFileName) throws IOException {
        String resourcePath = "src/test/resources/flows/" + jsonFileName;
        Path path = Paths.get(resourcePath);
        String jsonContent = Files.readString(path, StandardCharsets.UTF_8);
        JSONObject flowJson = JSON.parseObject(jsonContent);

        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("test-" + jsonFileName);
        apiInfo.setOptName("Test Flow: " + jsonFileName);
        apiInfo.setTopUnit("T0000001");
        apiInfo.setDataOptDescJson(flowJson);
        apiInfo.setExitWhenError(true);
        apiInfo.setLogLevel(1); // ERROR level

        return apiInfo;
    }

    /**
     * 创建数据操作上下文
     * @return DataOptContext 对象
     */
    protected DataOptContext createContext() {
        return new DataOptContext(Locale.CHINA);
    }
}
