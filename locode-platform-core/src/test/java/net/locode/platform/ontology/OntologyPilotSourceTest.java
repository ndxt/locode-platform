package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONObject;
import com.zaxxer.hikari.HikariDataSource;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.ontology.binding.DdeActionContractMapper;
import net.locode.platform.ontology.binding.DdeOntologyBindingAdapter;
import net.locode.platform.ontology.binding.PageOntologyBindingAdapter;
import net.locode.platform.ontology.binding.WorkflowOntologyBindingAdapter;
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
            var query = apiRows.stream().filter(row -> "G".equals(row.get("TASK_TYPE"))).findFirst().orElseThrow();
            var write = apiRows.stream().filter(row -> "P".equals(row.get("TASK_TYPE"))
                    || "U".equals(row.get("TASK_TYPE"))).findFirst().orElseThrow();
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
            String flowId = flowRows.get(0).get("FLOW_CODE").toString();
            String flowVersion = flowRows.get(0).get("FLOW_VERSION").toString();
            Assertions.assertTrue(dde.isImplementationAvailable(queryId));
            Assertions.assertTrue(dde.isImplementationAvailable(writeId));
            Assertions.assertNotNull(dde.getApiContract(queryId));
            Assertions.assertNotNull(dde.getApiContract(writeId));
            Assertions.assertNotNull(dde.getApiPublishTimeText(queryId));
            Assertions.assertTrue(workflow.isVersionAvailable(flowId, flowVersion));
            Assertions.assertFalse(workflow.isVersionAvailable(flowId, "2147483647"));
            Assertions.assertTrue(pages.isProjectionAvailable(pageRows.get(0).get("PAGE_ID").toString()));
            Assertions.assertFalse(dde.isImplementationAvailable("ontology_missing_test_source"));
            Assertions.assertFalse(pages.isProjectionAvailable("ontology_missing_test_source"));
            JSONObject report = new JSONObject().fluentPut("applicationId", app)
                    .fluentPut("publishedActiveApiCount", apiRows.size())
                    .fluentPut("publishedPageCount", pageRows.size())
                    .fluentPut("publishedFlowCount", flowRows.stream().map(row -> row.get("FLOW_CODE")).distinct().count())
                    .fluentPut("queryCandidate", query).fluentPut("writeCandidate", write)
                    .fluentPut("pageCandidate", pageRows.get(0)).fluentPut("workflowCandidate", flowRows.get(0));
            Files.writeString(Path.of("target/ontology-pilot-sources.json"), report.toJSONString());
        }
    }
}
