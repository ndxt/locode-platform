package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.SystemUserUnitFilterCalcContext;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Real organization/rank expression execution; only native directory reads use isolated fixtures. */
class FlowAssigneeDepartmentTest {
    private final FlowAssigneeResolverImpl resolver = new FlowAssigneeResolverImpl();

    @Test
    void uniqueWorkingDepartmentWinsOverAnEarlierAffiliationWithOriginalStrictRankCandidates() {
        try (Directory directory = new Directory(
                relation("employee", "tenant", "T", "B0"),
                relation("employee", "sales", "F", "B0"))) {
            Assertions.assertEquals(Set.of("sales-manager"), resolve(null));
        }
    }

    @Test
    void explicitFlowDepartmentWinsOverOtherWorkingRelationsAndDirectoryOrder() {
        try (Directory directory = new Directory(
                relation("employee", "hr", "F", "B0"),
                relation("employee", "sales", "F", "B0"))) {
            Assertions.assertEquals(Set.of("sales-manager"), resolve("sales"));
            Assertions.assertEquals(Set.of("hr-manager"), resolve("hr"));
            assertUnresolved(() -> resolve(null));
        }
    }

    @Test
    void affiliationAloneIsNotAnImplicitWorkDepartmentButAnExplicitMembershipIsHonored() {
        try (Directory directory = new Directory(relation("employee", "tenant", "T", "B0"))) {
            assertUnresolved(() -> resolve(null));
            Assertions.assertEquals(Set.of("tenant-manager"), resolve("tenant"));
        }
    }

    @Test
    void repeatedJobsInTheSameWorkingDepartmentDoNotCreateFalseAmbiguity() {
        UserUnit secondJob = relation("employee", "sales", "F", "B0");
        secondJob.setUserStation("second-station");
        try (Directory directory = new Directory(relation("employee", "sales", "F", "B0"), secondJob)) {
            Assertions.assertEquals(Set.of("sales-manager"), resolve(null));
        }
    }

    @Test
    void explicitMissingInactiveForeignOrUnrelatedDepartmentNeverFallsBackToAnotherMembership() {
        try (Directory directory = new Directory(relation("employee", "sales", "F", "B0"),
                relation("employee", "inactive", "F", "B0"), relation("employee", "foreign", "F", "B0"))) {
            directory.units.get("inactive").setUnitStatus("F");
            directory.units.get("foreign").setTopUnit("other-tenant");
            for (String explicit : List.of("missing", "inactive", "foreign", "hr")) {
                assertUnresolved(() -> resolve(explicit));
            }
            Assertions.assertEquals(Set.of("sales-manager"), resolve(null));
        }
    }

    @Test
    void foreignOrMalformedMembershipsDoNotBecomeAnImplicitDepartment() {
        UserUnit foreign = relation("employee", "sales", "F", "B0");
        foreign.setTopUnit("other-tenant");
        UserUnit otherUser = relation("someone-else", "hr", "F", "B0");
        try (Directory directory = new Directory(foreign)) {
            directory.repository.when(() -> CodeRepositoryUtil.listUserUnits("tenant", "employee"))
                    .thenReturn(List.of(foreign, otherUser));
            assertUnresolved(() -> resolve(null));
            assertUnresolved(() -> resolve("sales"));
        }
    }

    @Test
    void previousApproverUsesTheActualSubmittingPersonAndItsExplicitNodeDepartment() {
        try (Directory directory = new Directory(relation("delegate", "hr", "F", "B0"),
                relation("delegate", "sales", "F", "B0"))) {
            NodeInstance previous = new NodeInstance();
            previous.setUserCode("nominal-handler");
            previous.setLastUpdator("delegate");
            previous.setUnitCode("sales");
            Assertions.assertEquals(Set.of("sales-manager"),
                    resolver.calcFormulaApprover(flow(null), previous, "preApprover.deptManager"));
            previous.setUnitCode("tenant");
            assertUnresolved(() -> resolver.calcFormulaApprover(flow(null), previous, "preApprover.deptManager"));
            previous.setUnitCode(null);
            assertUnresolved(() -> resolver.calcFormulaApprover(flow(null), previous, "preApprover.deptManager"));
            previous.setLastUpdator(null);
            previous.setUserCode("delegate");
            previous.setUnitCode("hr");
            Assertions.assertEquals(Set.of("hr-manager"),
                    resolver.calcFormulaApprover(flow(null), previous, "preApprover.deptManager"));
        }
    }

    @Test
    void exactAdministrativePostAndStationSelectionRetainsWorkingRelationsWithoutAliases() {
        try (Directory directory = new Directory(relation("employee", "sales", "F", "B0"))) {
            NodeInfo node = new NodeInfo(); node.setNodeId("node"); node.setNodeCode("approval");
            FlowOptParamOptions options = new FlowOptParamOptions();
            options.setNodeUnits(Map.of("approval", "sales"));
            var context = new SystemUserUnitFilterCalcContext("tenant");
            node.setRoleType("XZ"); node.setRoleCode("manager-post");
            Assertions.assertEquals(Set.of("sales-manager"),
                    resolver.calcNodeUnitAndOperator(context, flow("sales"), "T", node, options, null).getRight());
            node.setRoleCode("部门经理");
            Assertions.assertTrue(resolver.calcNodeUnitAndOperator(context, flow("sales"), "T", node, options, null).getRight().isEmpty());
            node.setRoleType("GW"); node.setRoleCode("employee-station");
            Assertions.assertEquals(Set.of("employee"),
                    resolver.calcNodeUnitAndOperator(context, flow("sales"), "T", node, options, null).getRight());
            node.setRoleCode("manager-post");
            Assertions.assertTrue(resolver.calcNodeUnitAndOperator(context, flow("sales"), "T", node, options, null).getRight().isEmpty());
        }
    }

    @Test
    void incompleteRecognizedScopeFailsClosedWhileUnknownExpressionsAndLeaderDelegationAreUnchanged() {
        assertUnresolved(() -> resolver.calcFormulaApprover(null, null, "initiator.deptManager"));
        assertUnresolved(() -> resolver.calcFormulaApprover(flow(null), null, "preApprover.deptManager"));
        Assertions.assertNull(resolver.calcFormulaApprover(flow(null), null, "unknown.deptManager"));
        Assertions.assertNull(resolver.calcFormulaApprover(flow(null), null, "initiator.unknown"));
        FlowInstance noTenant = flow(null); noTenant.setTopUnit(null);
        assertUnresolved(() -> resolver.calcFormulaApprover(noTenant, null, "initiator.deptManager"));
        try (MockedStatic<SysUserFilterEngine> engine = Mockito.mockStatic(SysUserFilterEngine.class)) {
            engine.when(() -> SysUserFilterEngine.calcAllLeaderByUser("tenant", "employee")).thenReturn(Set.of("hierarchy-leader"));
            Assertions.assertEquals(Set.of("hierarchy-leader"),
                    resolver.calcFormulaApprover(flow(null), null, "initiator.leader"));
            engine.verify(() -> SysUserFilterEngine.calcAllLeaderByUser("tenant", "employee"));
        }
    }

    @Test
    void realRankExpressionsInitializeBothDirectionsAndKeepTheirExistingBounds() {
        try (Directory directory = new Directory(relation("employee", "sales", "F", "B0"))) {
            directory.all.add(relation("junior", "sales", "F", "C0"));
            SystemUserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext("tenant");
            context.addUnitParam("scope", "sales");
            context.addRankParam("cutoff", "B0");
            context.setFormula("D(scope)R(cutoff--)");
            Assertions.assertEquals(Set.of("sales-manager"), SysUserFilterEngine.calcRolesExp(context));
            context.setFormula("D(scope)R(cutoff++)");
            Assertions.assertEquals(Set.of("employee", "junior"), SysUserFilterEngine.calcRolesExp(context));
        }
    }

    @Test
    void originalHigherRankManagerSetIsRetainedRatherThanPickingOneOrApplyingAGlobalSelfFilter() {
        try (Directory directory = new Directory(relation("employee", "sales", "F", "B0"))) {
            directory.all.add(relation("second-manager", "sales", "F", "A0"));
            Assertions.assertEquals(Set.of("sales-manager", "second-manager"), resolve("sales"));
        }
    }

    @Test
    void equalOrMissingPostRankDoesNotBecomeAnAdministrativePostAliasOrAnUncheckedFailure() {
        for (String postRank : new String[]{"A0", null, ""}) {
            try (Directory directory = new Directory(relation("employee", "sales", "F", postRank))) {
                directory.userMemberships.get(0).setUserRank("JL");
                assertUnresolved(() -> resolve("sales"));
            }
        }
        try (Directory directory = new Directory()) {
            assertUnresolved(() -> resolve(null));
        }
    }

    @Test
    void actualSerialApprovalCallerCannotConvertRecognizedUnresolvedFormulaIntoLiteralOrOrdinaryAssignment() {
        FlowApproveServiceImpl approve = new FlowApproveServiceImpl();
        ReflectionTestUtils.setField(approve, "flowAssigneeResolver", resolver);
        try (Directory directory = new Directory(relation("employee", "hr", "F", "B0"),
                relation("employee", "sales", "F", "B0"))) {
            for (String mode : List.of("L", "F")) {
                NodeInfo node = new NodeInfo();
                node.setOptParam(JSONObject.of("approve", JSONObject.of("mode", mode, "param", "initiator.deptManager")));
                assertUnresolved(() -> approve.resolveFirstApprover(flow(null), null, node, null));
                Assertions.assertEquals("sales-manager", approve.resolveFirstApprover(flow("sales"), null, node, null));
                node.setOptParam(JSONObject.of("approve", JSONObject.of("mode", mode, "param", "literal-user")));
                Assertions.assertEquals("literal-user", approve.resolveFirstApprover(flow(null), null, node, null));
            }
        }
    }

    private static void assertUnresolved(org.junit.jupiter.api.function.Executable operation) {
        ObjectException error = Assertions.assertThrows(ObjectException.class, operation);
        Assertions.assertEquals(ObjectException.DATA_VALIDATE_ERROR, error.getExceptionCode());
        Assertions.assertNotNull(error.getMessage());
    }

    private Set<String> resolve(String unit) {
        return resolver.calcFormulaApprover(flow(unit), null, "initiator.deptManager");
    }

    private static FlowInstance flow(String unit) {
        FlowInstance result = new FlowInstance(); result.setTopUnit("tenant");
        result.setUserCode("employee"); result.setUnitCode(unit); return result;
    }

    private static UserUnit relation(String user, String unit, String type, String rank) {
        UserUnit row = new UserUnit(); row.setTopUnit("tenant"); row.setUserCode(user);
        row.setUnitCode(unit); row.setRelType(type); row.setPostRank(rank);
        row.setUserRank(user.endsWith("manager") ? "manager-post" : "employee-post");
        row.setUserStation(user.endsWith("manager") ? "manager-station" : "employee-station"); return row;
    }

    private static final class Directory implements AutoCloseable {
        final MockedStatic<CodeRepositoryUtil> repository = Mockito.mockStatic(CodeRepositoryUtil.class);
        final Map<String, UnitInfo> units = new HashMap<>();
        final List<UserUnit> all = new ArrayList<>();
        List<UserUnit> userMemberships;

        Directory(UserUnit... memberships) {
            for (String code : List.of("tenant", "sales", "hr", "inactive", "foreign")) {
                UnitInfo unit = new UnitInfo(); unit.setUnitCode(code); unit.setTopUnit("tenant");
                unit.setUnitStatus("T"); units.put(code, unit);
            }
            all.addAll(List.of(memberships)); userMemberships = List.of(memberships);
            for (String unit : List.of("tenant", "sales", "hr")) {
                all.add(relation(unit + "-manager", unit, "F", "A0"));
            }
            repository.when(() -> CodeRepositoryUtil.listUserUnits(Mockito.anyString(), Mockito.anyString()))
                    .thenAnswer(call -> userMemberships.stream().filter(row -> row.getUserCode().equals(call.getArgument(1))).toList());
            repository.when(() -> CodeRepositoryUtil.getUnitInfoByCode(Mockito.anyString(), Mockito.anyString()))
                    .thenAnswer(call -> units.get(call.getArgument(1)));
            repository.when(() -> CodeRepositoryUtil.listUnitUsers(Mockito.anyString(), Mockito.anyString()))
                    .thenAnswer(call -> all.stream().filter(row -> row.getUnitCode().equals(call.getArgument(1))).toList());
            repository.when(() -> CodeRepositoryUtil.listAllUserUnits("tenant")).thenReturn(all);
            repository.when(() -> CodeRepositoryUtil.listAllUnits("tenant")).thenAnswer(call -> List.copyOf(units.values()));
            repository.when(() -> CodeRepositoryUtil.getUserInfoByCode(Mockito.anyString(), Mockito.anyString()))
                    .thenAnswer(call -> { UserInfo user = new UserInfo(); user.setUserCode(call.getArgument(1)); user.setUserStatus("T"); return user; });
        }

        @Override public void close() { repository.close(); }
    }
}
