package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.po.RoleInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Import choices survive a new plan, while bound target roles retain their own definitions. */
class ProjectImportRoleMappingH2Test {
    @ParameterizedTest
    @ValueSource(strings = {"D", "S", "missing"})
    void repeatsUsePersistedRoleMappingWithoutRebindingOrOverwritingTargetRole(String sourceRoleType) {
        Fixture f = new Fixture();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            FrozenPlan first = f.plan(sourceRoleType, true);
            Assertions.assertEquals("target-role", first.bindings().get(role("source-role")).target().key().getString("roleCode"));
            f.apply(first);
            Assertions.assertEquals("target-role", f.env.jdbc.queryForObject("select ROLE_CODE from F_ROLE_POWER", String.class));
            Assertions.assertEquals(1, f.env.jdbc.queryForObject("select count(*) from F_APPLICATION_IMPORT_MAPPING where OBJECT_KIND='role' and PORTABLE_KEY='source-role'", Integer.class));
            f.env.jdbc.update("update F_ROLE_INFO set ROLE_NAME='Target renamed by administrator' where ROLE_CODE='target-role'");
            FrozenPlan second = f.plan(sourceRoleType, false);
            Assertions.assertEquals(first.bindings().get(role("source-role")).target(), second.bindings().get(role("source-role")).target());
            if ("S".equals(sourceRoleType)) Assertions.assertEquals(Decision.REUSE,
                    second.actions().stream().filter(row -> row.sourceKey().equals(role("source-role"))).findFirst().orElseThrow().decision());
            f.apply(second);
            Assertions.assertEquals("Target renamed by administrator", f.env.jdbc.queryForObject("select ROLE_NAME from F_ROLE_INFO where ROLE_CODE='target-role'", String.class));
            Assertions.assertEquals(1, f.env.jdbc.queryForObject("select count(*) from F_ROLE_INFO", Integer.class));
            Assertions.assertEquals(1, f.env.jdbc.queryForObject("select count(*) from F_ROLE_POWER", Integer.class));
        }
    }

    private static TypedKey role(String code) { return TypedKey.of("role", JSONObject.of("roleCode", code)); }

    private static class Fixture {
        final ProjectImportApplyManagerH2Test.Environment env = new ProjectImportApplyManagerH2Test.Environment();
        final ProjectImportPlanManagerImpl planner = new ProjectImportPlanManagerImpl();
        Fixture() {
            ProjectImportApplyManagerH2Test.schema(env.jdbc, RoleInfo.class); ProjectImportApplyManagerH2Test.schema(env.jdbc, RolePower.class);
            RoleInfoDao roles = new RoleInfoDao(); roles.setDataSource(env.applications.getDataSource());
            RolePowerDao powers = new RolePowerDao(); powers.setDataSource(env.applications.getDataSource());
            env.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('target-role','Keep target name','D','tenant','legacy-owner-app')");
            env.jdbc.update("update F_MODULE_INFO set SOURCE_ID='source-module' where MODULE_ID='B'");
            ReflectionTestUtils.setField(env.targets, "roles", roles); ReflectionTestUtils.setField(env.targets, "powers", powers);
            Object writer = ReflectionTestUtils.getField(env.apply, "drafts"); ReflectionTestUtils.setField(writer, "roles", roles); ReflectionTestUtils.setField(writer, "powers", powers);
            var identities = new ProjectImportIdentityResolver(); ReflectionTestUtils.setField(identities, "targets", env.targets);
            ReflectionTestUtils.setField(identities, "modules", ReflectionTestUtils.getField(env.targets, "modules"));
            var verifier = new ProjectImportBindingVerifierImpl(); ReflectionTestUtils.setField(verifier, "applications", env.applications);
            ReflectionTestUtils.setField(verifier, "writeGate", env.gate); ReflectionTestUtils.setField(verifier, "nativeTargets", env.targets);
            ReflectionTestUtils.setField(env.apply, "verifier", verifier);
            ReflectionTestUtils.setField(planner, "applications", env.applications); ReflectionTestUtils.setField(planner, "snapshots", new ProjectSnapshotManagerImpl());
            ReflectionTestUtils.setField(planner, "mappings", env.mapping); ReflectionTestUtils.setField(planner, "targets", env.targets);
            ReflectionTestUtils.setField(planner, "identities", identities); ReflectionTestUtils.setField(planner, "verifier", verifier);
            ReflectionTestUtils.setField(planner, "modules", ReflectionTestUtils.getField(env.targets, "modules"));
            ReflectionTestUtils.setField(planner, "references", ReflectionTestUtils.getField(env.apply, "references"));
            ReflectionTestUtils.setField(planner, "workspace", ReflectionTestUtils.getField(env.apply, "workspace"));
        }
        FrozenPlan plan(String roleType, boolean explicitRole) {
            ApplicationInfo source = new ApplicationInfo(); source.setApplicationId("A"); source.setTopUnit("source-tenant");
            source.setProjectIdentity("A".repeat(22)); source.setProjectRevision(1L);
            List<SnapshotDefinition> rows = new ArrayList<>();
            rows.add(new SnapshotDefinition("application", JSONObject.of("applicationId", "A"), "CURRENT", null, null, "PROJECT", JSONObject.of("applicationId", "A", "appName", "Source")));
            rows.add(new SnapshotDefinition("module", JSONObject.of("moduleId", "source-module"), "CURRENT", null, null, "PROJECT", JSONObject.of("moduleId", "source-module", "applicationId", "A", "moduleName", "Source module", "moduleType", "O")));
            if (!"missing".equals(roleType)) rows.add(new SnapshotDefinition("role", role("source-role").key(), "CURRENT", null, null,
                    "D".equals(roleType) ? "TENANT" : "PROJECT", JSONObject.of("roleCode", "source-role", "roleName", "Incoming role name", "roleType", roleType,
                    "topUnit", "source-tenant", "applicationId", "S".equals(roleType) ? "A" : null)));
            rows.add(new SnapshotDefinition("role", JSONObject.of("roleCode", "source-role", "optApiId", "source-module"), "CURRENT", null, null,
                    "PROJECT", JSONObject.of("roleCode", "source-role", "optApiId", "source-module", "powerType", "M")));
            ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(source, JSONObject.of("nodes", new JSONArray()), rows, new JSONArray()),
                    new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source");
            ApplicationInfo target = env.applications.getObjectById("B");
            JSONArray choices = new JSONArray();
            if (explicitRole) choices.add(JSONObject.of("source", JSONObject.of("kind", "role", "portableKey", "source-role"), "target", JSONObject.of("roleCode", "target-role")));
            JSONObject command = JSONObject.of("uploadId", "role-fixture", "selection", JSONObject.of("mode", "ALL", "nodeIds", new JSONArray(), "objectKeys", new JSONArray()),
                    "targetDirectoryId", null, "moduleBindings", JSONArray.of(JSONObject.of("source", JSONObject.of("kind", "module", "portableKey", "source-module"), "target", JSONObject.of("moduleId", "B"))),
                    "resourceBindings", choices, "confirmedUpdateKeys", JSONArray.of(JSONObject.of("kind", "module", "portableKey", "source-module")),
                    "expectedRevision", target.getProjectRevision().toString(), "expectedGeneration", target.getGeneration().toString());
            JSONObject preview = planner.planArchivePrepared("B", command, archive, new JSONArray(), env.user);
            Assertions.assertTrue(preview.getBooleanValue("canExecute"), preview.toJSONString());
            return planner.getFrozenPlan("B", preview.getString("planId"), preview.getString("fingerprint"), env.user)
                    .withOperationId(UUID.randomUUID().toString().replace("-", "").substring(0, 22));
        }
        void apply(FrozenPlan plan) { env.registerPlan(plan, "B"); env.transaction.executeWithoutResult(status -> env.apply.apply("B", plan, env.user)); }
    }
}
