package net.locode.platform.workflow.dao;

import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.UUID;

class FlowDefinitionPurgeTest {
    @Test
    void referencedDefinitionsRemainAvailableToExistingInstances() {
        SingleConnectionDataSource source = new SingleConnectionDataSource(
            "jdbc:h2:mem:flow_purge_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE",
            "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(source);
            jdbc.execute("create table f_flow_instance (flow_code varchar(32))");
            jdbc.execute("create table f_flow_define (flow_code varchar(32), is_deleted varchar(1))");
            jdbc.update("insert into f_flow_instance values ('used')");
            jdbc.update("insert into f_flow_define values ('used','T')");
            FlowInfoDao dao = new FlowInfoDao();
            dao.setDataSource(source);
            Assertions.assertThrows(ObjectException.class, () -> dao.deleteFlowByCode("app", "used"));
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from f_flow_define", Integer.class));
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from f_flow_instance", Integer.class));
        } finally {
            source.destroy();
        }
    }
}
