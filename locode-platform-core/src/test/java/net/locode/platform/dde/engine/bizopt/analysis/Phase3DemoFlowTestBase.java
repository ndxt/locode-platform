package net.locode.platform.dde.engine.bizopt.analysis;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.bizopt.data.DdeMysqlIntegrationTestBase;
import net.locode.platform.dde.engine.bizopt.data.WriteSqlOperation;
import net.locode.platform.dde.engine.bizopt.logic.AssignmentOperation;
import net.locode.platform.dde.engine.bizopt.logic.CheckRuleOperation;
import net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.FilterDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.JoinDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.RecordMatchOperation;
import net.locode.platform.dde.engine.bizopt.logic.SortDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.StatisticOperation;
import net.locode.platform.dde.engine.bizopt.logic.ToTreeOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.DataCheckRuleManager;
import net.locode.platform.resource.service.MetaDataCache;
import org.junit.jupiter.api.BeforeEach;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;

import static org.mockito.Mockito.mock;

/**
 * 阶段 3 五类 Demo 的流程级集成测试基类。
 *
 * <p>组合 {@link BizOptFlowImpl}（多节点流程引擎执行，自带 TransactionScope）与
 * {@link DdeMysqlIntegrationTestBase}（真实 MySQL 连接池 + 建表/清理/核对 + MetaDataCache stub）：
 * <ul>
 *   <li>注册 Demo 用到的 logic/analysis/data 算子并注入依赖（messageSource / 多表 MetaDataCache）；</li>
 *   <li>多表 MetaDataCache stub：Demo 中每个 tableId 返回对应 MetaTable，所有 databaseId 返回同一 DataService；</li>
 *   <li>从 document/dde/improve/phase3-examples/flows/ 加载流程 JSON 并执行。</li>
 * </ul>
 * Demo 流程输入全部用 defineData 内嵌，输出用 sqlWrite 落项目表（表名可替换、算子不改）。
 */
public abstract class Phase3DemoFlowTestBase extends DdeMysqlIntegrationTestBase {

    /** surefire 工作目录可能是仓库根或模块根，尝试多个相对路径定位流程文件。 */
    private static final String[] FLOW_ROOTS = {
        "document/dde/improve/phase3-examples/flows/",
        "../document/dde/improve/phase3-examples/flows/",
        "../../document/dde/improve/phase3-examples/flows/"
    };

    protected BizOptFlowImpl bizOptFlow;
    protected MetaDataCache metaDataCache;

    @BeforeEach
    void setUpDemoEngine() {
        // 父类 @BeforeEach 已建立 dataService() 与 messageSource()
        bizOptFlow = new BizOptFlowImpl();
        inject(bizOptFlow, "messageSource", messageSource());
        bizOptFlow.init();
        // schemaInspect 校验资源租户：把测试数据源标记为系统租户资源，放行任意上下文租户
        dataService().setTopUnit("system");
        metaDataCache = buildDemoMetaDataCache();
        registerDemoOperations();
    }

    private void registerDemoOperations() {
        // ---- logic 算子 ----
        DefineDataOperation defineData = new DefineDataOperation();
        inject(defineData, "messageSource", messageSource());
        reg("defineData", defineData);
        reg("map", new MapDataOperation());
        reg("filter", new FilterDataOperation());
        CheckRuleOperation check = new CheckRuleOperation();
        inject(check, "dataCheckRuleManager", mock(DataCheckRuleManager.class));
        inject(check, "metaDataCache", metaDataCache);
        reg("check", check);
        reg("join", new JoinDataOperation());
        AssignmentOperation assignment = new AssignmentOperation();
        inject(assignment, "messageSource", messageSource());
        reg("assignment", assignment);
        reg("stat", new StatisticOperation());
        reg("toTree", new ToTreeOperation());
        reg("sort", new SortDataOperation());

        // ---- analysis 原语 ----
        reg("schemaInspect", new SchemaInspectOperation(metaDataCache, messageSource()));
        reg("sqlAnalyze", new SqlAnalyzeOperation(messageSource()));
        reg("recordMatch", new RecordMatchOperation(messageSource()));

        // ---- data 原语（Demo 仅用 sqlWrite 落库；输入用 defineData，不用 query/sqlQuery）----
        WriteSqlOperation sqlWrite = new WriteSqlOperation();
        inject(sqlWrite, "metaDataCache", metaDataCache);
        inject(sqlWrite, "messageSource", messageSource());
        reg("sqlWrite", sqlWrite);
    }

    private void reg(String type, BizOperation op) {
        bizOptFlow.registerOperation(type, op);
    }

    /** 多表 MetaDataCache stub：tableId → 对应 MetaTable，任意 databaseId/serviceId → 同一 DataService。 */
    private MetaDataCache buildDemoMetaDataCache() {
        Map<String, MetaTable> tables = new HashMap<>();
        tables.put("asset_example", metaTable("asset_example", "asset_example", DEFAULT_SERVICE_ID,
            column("asset_id", FieldType.STRING, true, null),
            column("schema_name", FieldType.STRING, false, null),
            column("table_name", FieldType.STRING, false, null),
            column("table_type", FieldType.STRING, false, null)));
        tables.put("project_issue", metaTable("project_issue", "project_issue", DEFAULT_SERVICE_ID,
            column("issue_id", FieldType.STRING, true, null),
            column("rule_id", FieldType.STRING, false, null),
            column("biz_key", FieldType.STRING, false, null),
            column("fault_message", FieldType.STRING, false, null)));
        tables.put("standard_result", metaTable("standard_result", "standard_result", DEFAULT_SERVICE_ID,
            column("rec_id", FieldType.STRING, true, null),
            column("std_code", FieldType.STRING, false, null),
            column("std_name", FieldType.STRING, false, null),
            column("matched", FieldType.INTEGER, false, null)));
        tables.put("project_lineage", metaTable("project_lineage", "project_lineage", DEFAULT_SERVICE_ID,
            column("edge_id", FieldType.STRING, true, null),
            column("source_obj", FieldType.STRING, false, null),
            column("target_obj", FieldType.STRING, false, null),
            column("def_id", FieldType.STRING, false, null),
            column("edge_type", FieldType.STRING, false, null)));
        tables.put("match_candidate", metaTable("match_candidate", "match_candidate", DEFAULT_SERVICE_ID,
            column("candidate_id", FieldType.STRING, true, null),
            column("left_key", FieldType.STRING, false, null),
            column("right_key", FieldType.STRING, false, null),
            column("total_score", FieldType.NUMBER, false, null),
            column("status", FieldType.STRING, false, null)));
        return multiTableCache(tables, dataService());
    }

    protected MetaDataCache multiTableCache(Map<String, MetaTable> tables, DataService ds) {
        return new MetaDataCache() {
            @Override public DataService getDataService(String serviceId) { return ds; }
            @Override public MetaTable getTableInfo(String tableId) { return tables.get(tableId); }
            @Override public MetaTable getTableInfoWithRelations(String tableId) { return tables.get(tableId); }
            @Override public MetaTable getTableInfoWithParents(String tableId) { return tables.get(tableId); }
            @Override public MetaTable getTableInfoAll(String tableId) { return tables.get(tableId); }
            @Override public void evictTableInfo(String tableId) { /* no-op */ }
            @Override public void evictDataService(String serviceId) { /* no-op */ }
            @Override public void evictAll() { /* no-op */ }
        };
    }

    private Path resolveFlowPath(String flowFile) throws IOException {
        for (String root : FLOW_ROOTS) {
            Path p = Paths.get(root + flowFile);
            if (Files.exists(p)) {
                return p;
            }
        }
        throw new IOException("找不到流程文件: " + flowFile);
    }

    /** 从 phase3-examples/flows/ 加载流程 JSON 为可执行的 OptApiInfo。 */
    protected OptApiInfo loadFlowFromPath(String flowFile) throws IOException {
        Path path = resolveFlowPath(flowFile);
        String json = Files.readString(path);
        JSONObject flowJson = JSON.parseObject(json);
        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("phase3-" + flowFile);
        apiInfo.setOptName("Phase3 Demo: " + flowFile);
        apiInfo.setTopUnit("T0000001");
        apiInfo.setDataOptDescJson(flowJson);
        apiInfo.setExitWhenError(true);
        apiInfo.setLogLevel(1); // ERROR
        return apiInfo;
    }

    /** 加载并执行一个 Demo 流程，返回结果。引擎自带 TransactionScope。 */
    protected DataOptResult runDemo(String flowFile) throws Exception {
        OptApiInfo apiInfo = loadFlowFromPath(flowFile);
        DataOptContext ctx = context();
        return bizOptFlow.run(apiInfo, ctx);
    }
}
