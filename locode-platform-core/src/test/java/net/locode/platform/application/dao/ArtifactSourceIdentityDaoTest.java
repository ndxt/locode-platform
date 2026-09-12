package net.locode.platform.application.dao;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.workflow.dao.FlowInfoDao;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.UUID;

class ArtifactSourceIdentityDaoTest {
    private SingleConnectionDataSource dataSource;
    private JdbcTemplate jdbc;
    private PageDraftDao pages;
    private OptApiDraftDao apis;
    private FlowInfoDao flows;

    @BeforeEach
    void setup() {
        dataSource = new SingleConnectionDataSource("jdbc:h2:mem:source_" + UUID.randomUUID()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("create table f_page_draft (page_id varchar(32), application_id varchar(32), source_id varchar(32), is_deleted varchar(1))");
        jdbc.execute("create table f_opt_api_draft (opt_api_id varchar(32), application_id varchar(32), source_id varchar(32), is_deleted varchar(1))");
        jdbc.execute("create table f_flow_define (flow_code varchar(32), flow_version int, application_id varchar(32), source_id varchar(32), is_deleted varchar(1))");
        pages = new PageDraftDao(); pages.setDataSource(dataSource);
        apis = new OptApiDraftDao(); apis.setDataSource(dataSource);
        flows = new FlowInfoDao(); flows.setDataSource(dataSource);
    }

    @AfterEach
    void close() {
        if (dataSource != null) dataSource.destroy();
    }

    private void insert(String kind, String id, String application, String source, String deleted) {
        switch (kind) {
            case "page" -> jdbc.update("insert into f_page_draft values (?,?,?,?)", id, application, source, deleted);
            case "api" -> jdbc.update("insert into f_opt_api_draft values (?,?,?,?)", id, application, source, deleted);
            default -> jdbc.update("insert into f_flow_define values (?,0,?,?,?)", id, application, source, deleted);
        }
    }

    private String find(String kind, String source) {
        return switch (kind) {
            case "page" -> pages.findPageBySourceId("target", source);
            case "api" -> apis.findApiBySourceId("target", source);
            default -> flows.findFlowBySourceId("target", source);
        };
    }

    @ParameterizedTest
    @ValueSource(strings = {"page", "api", "flow"})
    void identityLookupUsesApplicationAndSourceWithoutModuleOrName(String kind) {
        insert(kind, "other", "foreign", "source", "F");
        insert(kind, "matched", "target", "source", "F");
        insert(kind, "unrelated", "target", null, "F");
        if ("flow".equals(kind)) jdbc.update("insert into f_flow_define values ('matched',1,'target','source','F')");
        Assertions.assertEquals("matched", find(kind, "source"));
        Assertions.assertNull(find(kind, "unknown"));
        Assertions.assertNull(find(kind, null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"page", "api", "flow"})
    void duplicateSourceAndDeletedTargetRequireExplicitResolution(String kind) {
        insert(kind, "deleted", "target", "deleted-source", "T");
        Assertions.assertThrows(ObjectException.class, () -> find(kind, "deleted-source"));
        insert(kind, "one", "target", "source", "F");
        insert(kind, "two", "target", "source", "F");
        Assertions.assertThrows(ObjectException.class, () -> find(kind, "source"));
    }
}
