package net.locode.platform.workflow.integration;

import com.centit.support.common.LeftRightPair;
import net.locode.platform.workflow.dao.FlowWorkTeamDao;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowWorkTeam;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.impl.FlowAssigneeResolverImpl;
import net.locode.platform.workflow.service.impl.FlowTeamServiceImpl;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.FileSystemResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Set;
import java.util.UUID;

class FlowWorkTeamTokenIntegrationTest {
    private final FlowTeamServiceImpl service = new FlowTeamServiceImpl();
    private final FlowWorkTeamDao dao = new FlowWorkTeamDao();
    private SingleConnectionDataSource source;

    @BeforeEach
    void upgradeExistingDatabase() throws Exception {
        source = new SingleConnectionDataSource("jdbc:h2:mem:team_" + UUID.randomUUID(), "sa", "", true);
        JdbcTemplate jdbc = new JdbcTemplate(source);
        jdbc.execute("""
            create table f_flow_work_team (
                flow_inst_id varchar(32) not null, role_code varchar(32) not null,
                user_code varchar(32) not null, run_token varchar(100) not null,
                user_order bigint, auth_desc varchar(255), auth_time timestamp,
                primary key (flow_inst_id, role_code, user_code))""");
        jdbc.update("insert into f_flow_work_team (flow_inst_id, role_code, user_code, run_token, auth_desc)"
            + " values ('flow', 'review', 'shared', 'T', 'original assignment')");
        ScriptUtils.executeSqlScript(source.getConnection(),
            new FileSystemResource("deploy/sql/20261109_work_team_token_h2.sql"));
        dao.setDataSource(source);
        ReflectionTestUtils.setField(service, "flowWorkTeamDao", dao);
    }

    @AfterEach
    void close() {
        source.destroy();
    }

    @Test
    void assigningAndDeletingOneScopePreservesGlobalAndSiblingAssignments() {
        service.assignFlowWorkTeam("flow", "review", "T.1", List.of("shared", "one", "shared"));
        service.assignFlowWorkTeam("flow", "review", "T.1", List.of("shared", "one"));
        service.assignFlowWorkTeam("flow", "review", "T.2", List.of("shared", "two"));
        Assertions.assertEquals(5, service.viewFlowWorkTeam("flow").size());

        // Replacement uses deleteObject on the loaded entity; its ORM identity must include the token.
        service.assignFlowWorkTeam("flow", "review", "T.1", List.of("one"));
        Assertions.assertEquals(List.of("one"), users("T.1"));
        Assertions.assertEquals(List.of("shared", "two"), users("T.2"));
        Assertions.assertEquals("original assignment", dao.listFlowWorkTeamByRole("flow", "review", "T").get(0).getAuthDesc());

        service.deleteFlowWorkTeam("flow", "review", "T.2", "two");
        Assertions.assertEquals(List.of("shared"), users("T.2"));
        service.deleteFlowWorkTeam("flow", "review", "T.2", null);
        Assertions.assertEquals(List.of("shared"), users("T"));
        Assertions.assertEquals(List.of("one"), users("T.1"));
        Assertions.assertTrue(users("T.2").isEmpty());
        service.deleteFlowWorkTeam("flow", "review", null, null);
        Assertions.assertTrue(service.viewFlowWorkTeam("flow").isEmpty());
    }

    @Test
    void roleExpressionsAndBjApproversUseOnlyTheClosestAncestorToken() {
        service.assignFlowWorkTeam("flow", "review", "T.1", List.of("first"));
        service.assignFlowWorkTeam("flow", "review", "T.10", List.of("tenth", "shared"));
        NodeInstance node = new NodeInstance();
        FlowInstance instance = new FlowInstance();
        FlowVariableTranslate vars = new FlowVariableTranslate(node, instance);
        vars.setFlowWorkTeam(service.viewFlowWorkTeam("flow"));
        NodeInfo next = new NodeInfo();
        next.setRoleType("BJ");
        next.setRoleCode("review");

        node.setRunToken("T.10.1");
        Assertions.assertEquals(Set.of("shared", "tenth"), vars.getUsersVariable("review"));
        // The next node's scope need not be the preceding node's scope.
        LeftRightPair<Set<String>, Set<String>> candidates = new FlowAssigneeResolverImpl()
            .calcNodeUnitAndOperator(null, instance, "T.1.1", next, new FlowOptParamOptions(), vars);
        Assertions.assertEquals(Set.of("first"), candidates.getRight());
        node.setRunToken("T.11");
        Assertions.assertEquals(Set.of("shared"), vars.getUsersVariable("review"));
        node.setRunToken("T");
        Assertions.assertEquals(Set.of("shared"), vars.getUsersVariable("review"));
        service.deleteFlowWorkTeam("flow", "review", "T", "shared");
        vars.setFlowWorkTeam(service.viewFlowWorkTeam("flow"));
        Assertions.assertTrue(vars.findFlowTeam("review", "T.11").isEmpty());
    }

    private List<String> users(String token) {
        return dao.listFlowWorkTeamByRole("flow", "review", token).stream()
            .map(FlowWorkTeam::getUserCode).sorted().toList();
    }
}
