package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONObject;
import com.zaxxer.hikari.HikariDataSource;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.ontology.binding.DdeActionContractMapper;
import net.locode.platform.ontology.binding.DdeOntologyBindingAdapter;
import net.locode.platform.ontology.binding.PageOntologyBindingAdapter;
import net.locode.platform.ontology.binding.WorkflowOntologyBindingAdapter;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.workflow.dao.FlowInfoDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;

/** Read-only real DAO + binding adapter checks; never execute the selected business APIs. */
class OntologyPilotSourceTest {
    @Test
    @EnabledIfEnvironmentVariable(named = "ONTOLOGY_PILOT_READONLY_URL", matches = ".+")
    void verifyPublishedSourcesAcrossModulesInSameApplication() throws Exception {
        try (HikariDataSource source = new HikariDataSource()) {
            source.setJdbcUrl(System.getenv("ONTOLOGY_PILOT_READONLY_URL"));
            source.setUsername(System.getenv("ONTOLOGY_PILOT_READONLY_USER"));
            source.setPassword(System.getenv("ONTOLOGY_PILOT_READONLY_PASSWORD"));
            source.setReadOnly(true);
            source.setMaximumPoolSize(1);
            source.setMinimumIdle(0);
            JdbcTemplate jdbc = new JdbcTemplate(source);
            String app = "P5r46zx8";
            String active = " and (IS_DELETED is null or IS_DELETED not in ('T','1'))";
            var apiRows = jdbc.queryForList("select OPT_API_ID,OPT_NAME,TASK_TYPE,MODULE_ID from F_OPT_API_INFO "
                    + "where APPLICATION_ID=? and OPT_STATUS='N' and PUBLISH_TIME is not null" + active, app);
            var pageRows = jdbc.queryForList("select PAGE_ID,PAGE_NAME,MODULE_ID from F_PAGE_DEFINE "
                    + "where APPLICATION_ID=? and PUBLISH_TIME is not null" + active, app);
            var flowRows = jdbc.queryForList("select FLOW_CODE,FLOW_NAME,FLOW_VERSION,MODULE_ID from F_FLOW_DEFINE "
                    + "where APPLICATION_ID=? and FLOW_VERSION>0 and FLOW_STATE in ('B','E')" + active
                    + " order by FLOW_VERSION desc", app);
            Assertions.assertFalse(pageRows.isEmpty());
            Assertions.assertFalse(flowRows.isEmpty());
            var query = apiRows.stream().filter(row -> "02c88339".equals(row.get("OPT_API_ID"))).findFirst().orElseThrow();
            var write = apiRows.stream().filter(row -> "c318262e2fc1".equals(row.get("OPT_API_ID"))).findFirst().orElseThrow();
            var registration = pageRows.stream().filter(row -> "d143277d".equals(row.get("PAGE_ID"))).findFirst().orElseThrow();
            var selectedFlow = flowRows.stream().filter(row -> "001592".equals(row.get("FLOW_CODE"))).findFirst().orElseThrow();
            OptApiInfoDao apiDao = new OptApiInfoDao(); apiDao.setDataSource(source);
            FlowInfoDao flowDao = new FlowInfoDao(); flowDao.setDataSource(source);
            PageDefineDao pageDao = new PageDefineDao(); pageDao.setDataSource(source);
            DdeOntologyBindingAdapter dde = new DdeOntologyBindingAdapter();
            ReflectionTestUtils.setField(dde, "optApiInfoDao", apiDao);
            ReflectionTestUtils.setField(dde, "contractMapper", new DdeActionContractMapper());
            WorkflowOntologyBindingAdapter workflow = new WorkflowOntologyBindingAdapter();
            ReflectionTestUtils.setField(workflow, "flowInfoDao", flowDao);
            PageOntologyBindingAdapter pages = new PageOntologyBindingAdapter();
            ReflectionTestUtils.setField(pages, "pageDefineDao", pageDao);
            String queryId = query.get("OPT_API_ID").toString();
            String writeId = write.get("OPT_API_ID").toString();
            String flowId = selectedFlow.get("FLOW_CODE").toString();
            String flowVersion = selectedFlow.get("FLOW_VERSION").toString();
            Assertions.assertTrue(dde.isImplementationAvailable(queryId));
            Assertions.assertTrue(dde.isImplementationAvailable(writeId));
            Assertions.assertNotNull(dde.getApiContract(queryId));
            Assertions.assertNotNull(dde.getApiContract(writeId));
            Assertions.assertEquals(6, dde.getApiContract(queryId).getJSONArray("parameters").size());
            var writeApi = apiDao.getObjectById(writeId);
            Assertions.assertEquals("G", writeApi.getTaskType(), "HTTP method must not determine command risk");
            String writes = writeApi.getDataOptDescJson().toJSONString().toLowerCase(java.util.Locale.ROOT);
            Assertions.assertTrue(writes.matches("(?s).*(insert\\s+into|update|merge\\s+into)\\s+opt_base_info.*"));
            Assertions.assertTrue(writes.matches("(?s).*(insert\\s+into|update|merge\\s+into)\\s+opt_apply_info.*"));
            String pageMethods = pageDao.getObjectById("d143277d").getDataStructure().toJSONString();
            Assertions.assertTrue(pageMethods.contains(queryId) && pageMethods.contains(writeId)
                    && pageMethods.contains("032fae383093"));
            Assertions.assertTrue(pageDao.getObjectById("a0b6fae9").getDataStructure().toJSONString().contains("b59cc36ffe14"));
            Assertions.assertTrue(flowDao.getFlowDefineById(flowId, Integer.parseInt(flowVersion))
                    .getFlowJsonDesc().toJSONString().contains("a0b6fae9"));
            Assertions.assertNotNull(dde.getApiPublishTimeText(queryId));
            Assertions.assertTrue(workflow.isVersionAvailable(flowId, flowVersion));
            Assertions.assertFalse(workflow.isVersionAvailable(flowId, "2147483647"));
            Assertions.assertTrue(pages.isProjectionAvailable(registration.get("PAGE_ID").toString()));
            Assertions.assertFalse(dde.isImplementationAvailable("ontology_missing_test_source"));
            Assertions.assertFalse(pages.isProjectionAvailable("ontology_missing_test_source"));
            JSONObject report = new JSONObject().fluentPut("applicationId", app)
                    .fluentPut("publishedActiveApiCount", apiRows.size())
                    .fluentPut("publishedPageCount", pageRows.size())
                    .fluentPut("publishedFlowCount", flowRows.stream().map(row -> row.get("FLOW_CODE")).distinct().count())
                    .fluentPut("queryCandidate", query).fluentPut("writeCandidate", write)
                    .fluentPut("pageCandidate", registration).fluentPut("workflowCandidate", selectedFlow);
            Files.writeString(Path.of("target/ontology-pilot-sources.json"), report.toJSONString());
        }
    }
}
