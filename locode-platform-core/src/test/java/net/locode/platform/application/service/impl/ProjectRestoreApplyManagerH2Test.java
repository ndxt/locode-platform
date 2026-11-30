package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.*;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Change;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Decision;
import net.locode.platform.application.service.ProjectRestoreApplyManager.FrozenPlan;
import net.locode.platform.application.service.ProjectSnapshotManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.FlowTransitionDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Real platform DAOs, native target/binding proof and one platform transaction; journal failure is an explicit seam. */
class ProjectRestoreApplyManagerH2Test {
    private static final String IDENTITY = "I".repeat(22), OPERATION = "O".repeat(22);

    @Test
    void releasedBaselineCreatesDraftGraphAndTableDesignWithoutChangingFormalRowsOrPhysicalTable() {
        Environment env = new Environment(); env.addTable(false); ProjectSnapshotManager collector = env.snapshotCollector();
        MetaTableDao formalTables = new MetaTableDao(); formalTables.setDataSource(env.data);
        MetaColumnDao formalColumns = new MetaColumnDao(); formalColumns.setDataSource(env.data);
        MetaTable metadata = new MetaTable(); metadata.setTableId("release-metadata"); metadata.setServiceId("database");
        metadata.setTableName("ORIGINAL_TABLE"); metadata.setTableType("T"); metadata.setTableLabelName("Released table"); formalTables.saveNewObject(metadata);
        net.locode.platform.resource.po.MetaColumn column = new net.locode.platform.resource.po.MetaColumn();
        column.setTableId(metadata.getTableId()); column.setColumnName("ID"); column.setFieldType("Integer");
        column.setColumnType("INTEGER"); column.setColumnLength(10); column.setPrimaryKey(true); column.setMandatory(true); formalColumns.saveNewObject(column);
        ApplicationDocument design = new ApplicationDocument(); design.setDocId("release-design"); design.setApplicationId("B");
        design.setDocType("tableDesign"); design.setDocName("Historical ER");
        design.setDocContent(JSONObject.of("type", "database-er-module-table-design", "format", "unified", "version", 2,
                "resources", JSONArray.of(JSONObject.of("resourceId", "database")), "tables", JSONArray.of(JSONObject.of("id", "local-table", "resourceId", "database", "tableName", "ORIGINAL_TABLE",
                        "sources", JSONObject.of("metadata", JSONObject.of("id", metadata.getTableId(), "columns", new JSONArray()), "draft", JSONObject.of("id", "original-table")))),
                "graph", JSONObject.of("tables", new JSONArray())).toJSONString()); env.documents.saveNewObject(design);
        FlowInfo published = new FlowInfo(); published.setFlowCode("release-flow"); published.setFlowVersion(7); published.setApplicationId("B");
        published.setTopUnit("tenant"); published.setModuleId("original-update"); published.setFlowName("Formal historical flow"); published.setFlowState("B");
        NodeInfo node = new NodeInfo(); node.setNodeId("published-node"); node.setFlowCode(published.getFlowCode()); node.setFlowVersion(7); node.setNodeName("Formal node");
        node.setNodeCode("business-code"); node.setOptParam(JSONObject.of("expression", "published-node ordinary text")); env.nodes.saveNewObject(node);
        FlowTransition transition = new FlowTransition(); transition.setTransId("published-transition"); transition.setFlowCode(published.getFlowCode()); transition.setFlowVersion(7);
        transition.setStartNodeId(node.getNodeId()); transition.setEndNodeId(node.getNodeId()); env.transitions.saveNewObject(transition);
        published.setFirstNodeId(node.getNodeId()); published.setFlowJsonDesc(JSONObject.of("nodeList", JSONArray.of(ProjectImportNativeKeys.entity(node)), "transList", JSONArray.of(ProjectImportNativeKeys.entity(transition))));
        env.flows.saveNewObject(published);
        env.jdbc.execute("create table RESTORE_PHYSICAL_SENTINEL(ID integer primary key, CURRENT_VALUE varchar(50))");
        env.jdbc.update("insert into RESTORE_PHYSICAL_SENTINEL values(1,'physical unchanged')");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage released = collector.capture("B", new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.RELEASE,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
            ProjectArchivePackage protection = collector.capture("B", new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
            JSONObject formalFlow = ProjectImportNativeKeys.entity(env.flows.getFlowDefineById(published.getFlowCode(), 7));
            JSONObject formalNode = ProjectImportNativeKeys.entity(env.nodes.getObjectById(node.getNodeId()));
            JSONObject formalTransition = ProjectImportNativeKeys.entity(env.transitions.getObjectById(transition.getTransId()));
            JSONObject formalMetadata = ProjectImportNativeKeys.entity(formalTables.getObjectById(metadata.getTableId()));
            ReleasedDraftProjection projection = new ReleasedDraftProjection(); wire(projection, "tableDrafts", env.tables);
            ProjectArchivePackage projected = projection.project(env.application(), released, protection);
            FrozenPlan plan = env.register(env.restore.prepare("B", projected, protection, env.user)); env.apply(plan);
            FlowInfo actual = env.flows.getFlowDefineWithReferencesById(published.getFlowCode(), 0);
            Assertions.assertEquals("A", actual.getFlowState()); Assertions.assertNull(actual.getFirstNodeId());
            Assertions.assertEquals(1, actual.getNodeList().size()); Assertions.assertEquals(1, actual.getTransList().size());
            Assertions.assertNotEquals(node.getNodeId(), actual.getNodeList().get(0).getNodeId());
            Assertions.assertNotEquals(transition.getTransId(), actual.getTransList().get(0).getTransId());
            Assertions.assertEquals(actual.getNodeList().get(0).getNodeId(), actual.getTransList().get(0).getStartNodeId());
            Assertions.assertEquals(actual.getNodeList().get(0).getNodeId(), actual.getFlowJsonDesc().getJSONArray("nodeList").getJSONObject(0).getString("nodeId"));
            Assertions.assertEquals(formalFlow, ProjectImportNativeKeys.entity(env.flows.getFlowDefineById(published.getFlowCode(), 7)));
            Assertions.assertEquals(formalNode, ProjectImportNativeKeys.entity(env.nodes.getObjectById(node.getNodeId())));
            Assertions.assertEquals(formalTransition, ProjectImportNativeKeys.entity(env.transitions.getObjectById(transition.getTransId())));
            Assertions.assertEquals(formalMetadata, ProjectImportNativeKeys.entity(formalTables.getObjectById(metadata.getTableId())));
            TableStruct draft = env.tables.getObjectById("original-table");
            Assertions.assertEquals("N", draft.getPublishStatus()); Assertions.assertEquals("Released table", draft.getTableLabelName());
            JSONObject actualDesign = JSON.parseObject(env.documents.getObjectById("release-design").getDocContent());
            JSONObject source = actualDesign.getJSONArray("tables").getJSONObject(0).getJSONObject("sources");
            Assertions.assertEquals(Set.of("draft"), source.keySet()); Assertions.assertEquals(draft.getTableId(), source.getJSONObject("draft").getString("id"));
            Assertions.assertEquals(draft.getDraftFingerprint(), source.getJSONObject("draft").getString("draftFingerprint"));
            Assertions.assertEquals("physical unchanged", env.jdbc.queryForObject("select CURRENT_VALUE from RESTORE_PHYSICAL_SENTINEL where ID=1", String.class));
            Assertions.assertEquals(1, env.jdbc.queryForObject("select count(*) from F_META_COLUMN where TABLE_ID='release-metadata'", Integer.class));
            env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void flowRestoreReplacesOnlyTheDraftGraphAndIgnoresFormalGraphChangesInItsCas() {
        Environment env = new Environment();
        FlowInfo draft = new FlowInfo(); draft.setFlowCode("original-flow"); draft.setFlowVersion(0);
        draft.setApplicationId("B"); draft.setTopUnit("tenant"); draft.setModuleId("original-update");
        draft.setFlowName("Historical flow"); draft.setFlowState("D"); draft.setFirstNodeId("original-node");
        draft.setFlowJsonDesc(JSONObject.of("historical", true, "nullable", null)); env.flows.saveNewObject(draft);
        env.jdbc.update("update F_FLOW_DEFINE set FLOW_JSON_DESC=? where FLOW_CODE='original-flow' and FLOW_VERSION=0", JSON.toJSONString(draft.getFlowJsonDesc(), JSONWriter.Feature.WriteMapNullValue));
        NodeInfo node = new NodeInfo(); node.setNodeId("original-node"); node.setFlowCode(draft.getFlowCode()); node.setFlowVersion(0);
        node.setNodeName("Historical node"); node.setNodeDesc(null);
        node.setOptParam(JSONObject.of("nullable", null, "nested", JSONObject.of("leaf", null), "rawExpression", "unresolved-business-value")); env.nodes.saveNewObject(node);
        env.jdbc.update("update F_FLOW_NODE_INFO set OPT_PARAM=? where NODE_ID='original-node'", JSON.toJSONString(node.getOptParam(), JSONWriter.Feature.WriteMapNullValue));
        FlowTransition transition = new FlowTransition(); transition.setTransId("original-transition"); transition.setFlowCode(draft.getFlowCode()); transition.setFlowVersion(0);
        transition.setStartNodeId(node.getNodeId()); transition.setEndNodeId(node.getNodeId()); transition.setTransName("Historical transition"); transition.setTransCondition(null); env.transitions.saveNewObject(transition);
        JSONObject sourceNode = ProjectImportNativeKeys.entity(env.nodes.getObjectById(node.getNodeId()));
        JSONObject sourceTransition = ProjectImportNativeKeys.entity(env.transitions.getObjectById(transition.getTransId()));
        FlowInfo published = JSON.parseObject(JSON.toJSONString(draft)).toJavaObject(FlowInfo.class); published.setFlowVersion(7); published.setFlowName("Published flow"); env.flows.saveNewObject(published);
        NodeInfo formalNode = new NodeInfo(); formalNode.setNodeId("formal-node"); formalNode.setFlowCode(draft.getFlowCode()); formalNode.setFlowVersion(7); formalNode.setNodeName("Published node"); env.nodes.saveNewObject(formalNode);
        FlowTransition formalTransition = new FlowTransition(); formalTransition.setTransId("formal-transition"); formalTransition.setFlowCode(draft.getFlowCode()); formalTransition.setFlowVersion(7); formalTransition.setStartNodeId(formalNode.getNodeId()); formalTransition.setEndNodeId(formalNode.getNodeId()); env.transitions.saveNewObject(formalTransition);
        ApplicationDocument workspace = env.documents.getObjectById(ApplicationDocument.buildSingletonDocId("B", "workspace"));
        JSONObject workspaceBody = JSON.parseObject(workspace.getDocContent());
        workspaceBody.getJSONObject("fileTree").getJSONArray("nodes").add(JSONObject.of("id", "flow-file", "parentId", "current-directory", "type", "file", "docType", "flow", "name", "Historical flow", "remoteId", draft.getFlowCode()));
        workspace.setDocContent(workspaceBody.toJSONString()); env.documents.mergeObject(workspace);
        ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            env.jdbc.update("update F_FLOW_DEFINE set FLOW_STATE='A',FLOW_JSON_DESC=? where FLOW_CODE='original-flow' and FLOW_VERSION=0", "{\"current\":true}");
            env.jdbc.update("update F_FLOW_NODE_INFO set NODE_NAME='Current node',OPT_PARAM=? where NODE_ID='original-node'", "{\"current\":true}");
            env.jdbc.update("update F_FLOW_TRANSITION set TRANS_NAME='Current transition' where TRANS_ID='original-transition'");
            NodeInfo stale = new NodeInfo(); stale.setNodeId("stale-node"); stale.setFlowCode(draft.getFlowCode()); stale.setFlowVersion(0); env.nodes.saveNewObject(stale);
            FlowTransition staleTransition = new FlowTransition(); staleTransition.setTransId("stale-transition"); staleTransition.setFlowCode(draft.getFlowCode()); staleTransition.setFlowVersion(0); env.transitions.saveNewObject(staleTransition);
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
            TypedKey key = key("flow", "flowCode", draft.getFlowCode());
            String digest = env.targets.loadRestoreNativeTargets(env.application(), List.of(key), List.of(), false).get(key).contentDigest();
            env.jdbc.update("update F_FLOW_DEFINE set FLOW_NAME='Published later' where FLOW_CODE='original-flow' and FLOW_VERSION=7");
            env.jdbc.update("update F_FLOW_NODE_INFO set NODE_NAME='Published later' where NODE_ID='formal-node'");
            Assertions.assertEquals(digest, env.targets.loadRestoreNativeTargets(env.application(), List.of(key), List.of(), false).get(key).contentDigest());
            JSONObject formalFlowBefore = ProjectImportNativeKeys.entity(env.flows.getFlowDefineById(draft.getFlowCode(), 7));
            JSONObject formalNodeBefore = ProjectImportNativeKeys.entity(env.nodes.getObjectById(formalNode.getNodeId()));
            JSONObject formalTransitionBefore = ProjectImportNativeKeys.entity(env.transitions.getObjectById(formalTransition.getTransId()));
            env.apply(plan);
            Assertions.assertEquals("D", env.flows.getFlowDefineById(draft.getFlowCode(), 0).getFlowState());
            Assertions.assertEquals(draft.getFlowJsonDesc(), env.flows.getFlowDefineById(draft.getFlowCode(), 0).getFlowJsonDesc());
            Assertions.assertEquals(sourceNode, ProjectImportNativeKeys.entity(env.nodes.getObjectById(node.getNodeId())));
            Assertions.assertEquals(sourceTransition, ProjectImportNativeKeys.entity(env.transitions.getObjectById(transition.getTransId())));
            Assertions.assertNull(env.nodes.getObjectById(stale.getNodeId())); Assertions.assertNull(env.transitions.getObjectById(staleTransition.getTransId()));
            Assertions.assertEquals(formalFlowBefore, ProjectImportNativeKeys.entity(env.flows.getFlowDefineById(draft.getFlowCode(), 7)));
            Assertions.assertEquals(formalNodeBefore, ProjectImportNativeKeys.entity(env.nodes.getObjectById(formalNode.getNodeId())));
            Assertions.assertEquals(formalTransitionBefore, ProjectImportNativeKeys.entity(env.transitions.getObjectById(formalTransition.getTransId())));
            env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void tableRestoreReadsAndLocksOnlyTheDraftWithoutConsultingFormalMetadataDaos() {
        Environment env = new Environment(); env.addTable(false);
        ApplicationDocument design = new ApplicationDocument(); design.setDocId("original-table-design"); design.setApplicationId("B");
        design.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN); design.setDocName("Owned table design");
        design.setDocContent(JSONObject.of("format", "unified", "tables", JSONArray.of(JSONObject.of("id", "local-table", "resourceId", "database",
                "sources", JSONObject.of("draft", JSONObject.of("id", "original-table"))))).toJSONString()); env.documents.saveNewObject(design);
        env.jdbc.update("update F_TABLE_STRUCT set TABLE_NAME='HISTORICAL_TABLE',PUBLISH_STATUS='S' where TABLE_ID='original-table'");
        ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            var sourceTable = ProjectArchiveIO.decodeDefinitions(source).stream().filter(row -> "table".equals(row.objectKey().getString("kind")) && "DRAFT".equals(row.state())).findFirst().orElseThrow();
            Assertions.assertEquals("HISTORICAL_TABLE", sourceTable.body().getString("tableName")); Assertions.assertEquals("S", sourceTable.body().getString("publishStatus"));
            env.jdbc.update("update F_TABLE_STRUCT set TABLE_NAME='CURRENT_TABLE',PUBLISH_STATUS='W' where TABLE_ID='original-table'");
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            MetaTableDao formalTables = Mockito.mock(MetaTableDao.class); MetaColumnDao columns = Mockito.mock(MetaColumnDao.class); MetaRelationDao relations = Mockito.mock(MetaRelationDao.class);
            wire(env.targets, "tables", formalTables); wire(env.targets, "columns", columns); wire(env.targets, "relations", relations);
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user)); env.apply(plan);
            TableStruct restored = env.tables.getObjectById("original-table");
            Assertions.assertEquals("HISTORICAL_TABLE", restored.getTableName()); Assertions.assertEquals("S", restored.getPublishStatus());
            Mockito.verifyNoInteractions(formalTables, columns, relations); env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void sameProjectGitRestoreKeepsRawSetupDanglingReferencesAndJsonDocumentStrings() {
        Environment env = new Environment(); env.addApiDraft();
        JSONObject setup = JSONObject.of("loginPage", "legacy-login", "frameworkPage", JSONObject.of("source", "platform", "id", "missing-page"),
                "i18n", true, "customExtension", JSONObject.of("nullable", null, "values", JSONArray.of(null, "原文\r\n")),
                "im", JSONObject.of("groupId", "runtime-group"));
        env.jdbc.update("update F_APPLICATION_INFO set APP_SET_UP=? where APPLICATION_ID='B'", JSON.toJSONString(setup, JSONWriter.Feature.WriteMapNullValue));
        OptApiDraft api = env.apiDrafts.getObjectById("original-api");
        JSONObject gateway = JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(JSONObject.of("kind", "call-module",
                "config", JSONObject.of("optApiId", "missing-api"))), "links", new JSONArray());
        api.setDataOptDescJson(gateway); env.apiDrafts.updateObject(api);
        JSONObject content = JSONObject.of("nullable", null, "values", JSONArray.of(JSONObject.of("value", null), null), "source", "原文\r\n");
        ApplicationDocument document = new ApplicationDocument(); document.setDocId("original-json-document"); document.setApplicationId("B");
        document.setModuleId("original-update"); document.setDocType("ontology"); document.setDocName("Original JSON");
        document.setDocContent(JSON.toJSONString(content, JSONWriter.Feature.WriteMapNullValue)); env.documents.saveNewObject(document);
        ApplicationDocument workspace = env.documents.getObjectById(ApplicationDocument.buildSingletonDocId("B", "workspace"));
        JSONObject workspaceBody = JSON.parseObject(workspace.getDocContent());
        workspaceBody.getJSONObject("fileTree").getJSONArray("nodes").add(JSONObject.of("id", "json-document-node", "parentId", "current-directory",
                "type", "file", "docType", "ontology", "name", "Original JSON", "remoteId", document.getDocId()));
        workspace.setDocContent(workspaceBody.toJSONString()); env.documents.mergeObject(workspace);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            Assertions.assertTrue(source.manifest().getJSONArray("dependencies").stream().anyMatch(value ->
                    "missing-api".equals(((JSONObject) value).getJSONObject("toObjectKey").getString("portableKey"))));
            Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.validate(source));
            env.jdbc.update("update F_APPLICATION_INFO set APP_SET_UP=? where APPLICATION_ID='B'",
                    JSON.toJSONString(JSONObject.of("currentOnly", true, "im", JSONObject.of("groupId", "runtime-group"))));
            api.setDataOptDescJson(JSONObject.of("nodes", new JSONArray(), "links", new JSONArray(), "current", true)); env.apiDrafts.updateObject(api);
            document.setDocContent("{\"current\":true}"); env.documents.mergeObject(document);
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
            env.apply(plan);
            Assertions.assertEquals(setup, env.application().getAppSetUp());
            Assertions.assertEquals(gateway, env.apiDrafts.getObjectById("original-api").getDataOptDescJson());
            Assertions.assertEquals(content, JSON.parseObject(env.documents.getObjectById(document.getDocId()).getDocContent()));
            var frozen = ProjectRestoreAppliedArchiveSupport.read(env.operation());
            Assertions.assertFalse(ProjectArchiveIO.decodeDefinitions(frozen).isEmpty());
            Assertions.assertEquals(setup, JSON.parseObject(frozen.files().get(".locode/application.json")).getJSONObject("appSetUp"));
            env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void ownedManifestCannotRestoreAProjectBodyIntoAnotherApplication() {
        Environment env = new Environment(); List<SnapshotDefinition> rows = env.currentDefinitions();
        List<SnapshotDefinition> forged = new ArrayList<>();
        for (SnapshotDefinition row : rows) {
            JSONObject body = row.body();
            if ("module".equals(row.kind()) && "original-update".equals(row.sourceKey().getString("moduleId"))) body.put("applicationId", "other-application");
            forged.add(new SnapshotDefinition(row.kind(), row.sourceKey(), row.state(), row.version(), row.docType(), row.scope(), body));
        }
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ObjectException rejected = Assertions.assertThrows(ObjectException.class, () -> env.restore.prepare("B", env.capture(1, forged), env.capture(7, rows), env.user));
            Assertions.assertEquals("SAME_PROJECT_BODY_REQUIRED", blockedCode(rejected));
            env.assertCounters(7, 2); env.assertSentinels();
        }
    }

    @Test
    void sameProjectOwnedPageAndApiRestoreTheirMissingModuleReferencesWithoutChangingImportOwnership() {
        Environment env = new Environment(); env.addApiDraft(); env.addPageDraft();
        JSONObject apiBody = JSONObject.of("historical", true, "source", "原文\r\n");
        JSONObject pageBody = JSONObject.of("historical", true, "nullable", null);
        env.jdbc.update("update F_OPT_API_DRAFT set MODULE_ID='missing-historical-module',DATA_OPT_DESC_JSON=? where OPT_API_ID='original-api'", apiBody.toJSONString());
        env.jdbc.update("update F_PAGE_DRAFT set MODULE_ID='missing-historical-module',PAGE_DEFINITION=? where PAGE_ID='original-page'",
                JSON.toJSONString(pageBody, JSONWriter.Feature.WriteMapNullValue));
        ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            env.jdbc.update("update F_OPT_API_DRAFT set MODULE_ID='missing-current-module',DATA_OPT_DESC_JSON=? where OPT_API_ID='original-api'", "{\"current\":true}");
            env.jdbc.update("update F_PAGE_DRAFT set MODULE_ID='missing-current-module',PAGE_DEFINITION=? where PAGE_ID='original-page'", "{\"current\":true}");
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            List<TypedKey> keys = List.of(key("api", "optApiId", "original-api"), key("page", "pageId", "original-page"));
            Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> strict = env.targets.loadNativeTargets(env.application(), keys);
            for (TypedKey key : keys) Assertions.assertFalse(strict.get(key).authorized());
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
            env.apply(plan);
            Assertions.assertEquals("missing-historical-module", env.apiDrafts.getObjectById("original-api").getModuleId());
            Assertions.assertEquals("missing-historical-module", env.pageDrafts.getObjectById("original-page").getModuleId());
            Assertions.assertEquals(apiBody, env.apiDrafts.getObjectById("original-api").getDataOptDescJson());
            Assertions.assertEquals(pageBody, env.pageDrafts.getObjectById("original-page").getPageDefinition());
            env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void restoreMissingModuleModeStillRejectsActualForeignApplicationAndTenantRows() {
        for (String foreignColumn : List.of("APPLICATION_ID", "TOP_UNIT")) {
            Environment env = new Environment(); env.addApiDraft();
            env.jdbc.update("update F_OPT_API_DRAFT set MODULE_ID='missing-module' where OPT_API_ID='original-api'");
            try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                ProjectArchivePackage source = env.snapshotCollector().capture("B", new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                        ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
                env.jdbc.update("update F_OPT_API_DRAFT set " + foreignColumn + "='foreign' where OPT_API_ID='original-api'");
                ObjectException rejected = Assertions.assertThrows(ObjectException.class, () -> env.restore.prepare("B", source, source, env.user));
                Assertions.assertEquals("ORIGINAL_KEY_OCCUPIED", blockedCode(rejected));
                Assertions.assertEquals("foreign", env.jdbc.queryForObject("select " + foreignColumn + " from F_OPT_API_DRAFT where OPT_API_ID='original-api'", String.class));
                env.assertCounters(7, 2); env.assertSentinels();
            }
        }
    }

    @Test
    void restoreRolePowerUsesActualProjectRoleOwnershipButCannotOverrideAForeignActualApi() {
        Environment env = new Environment(); env.addApiDraft();
        env.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('project-role','Project role','S','tenant','B')");
        env.jdbc.update("insert into F_ROLE_POWER(ROLE_CODE,OPT_API_ID,POWER_TYPE) values('project-role','original-api','A')");
        TypedKey power = TypedKey.of("role", JSONObject.of("roleCode", "project-role", "optApiId", "original-api"));
        JSONObject sourceBody = ProjectImportNativeKeys.entity(env.apiDrafts.getObjectById("original-api"));
        sourceBody.put("moduleId", "missing-historical-module");
        ProjectImportDefinition sourceApi = ProjectImportDefinition.of("api", JSONObject.of("optApiId", "original-api"),
                "DRAFT", "0", "PROJECT", "api", sourceBody);
        env.apiDrafts.deleteObjectById("original-api");
        Assertions.assertFalse(env.targets.loadNativeTargets(env.application(), List.of(power)).get(power).authorized());
        Assertions.assertTrue(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(sourceApi), false).get(power).authorized());
        Assertions.assertTrue(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(), false).get(power).authorized());
        sourceBody.put("applicationId", "C");
        env.apiDrafts.saveNewObject(sourceBody.toJavaObject(OptApiDraft.class));
        Assertions.assertFalse(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(sourceApi), false).get(power).authorized());
        Assertions.assertEquals(1, env.count("F_ROLE_POWER", "ROLE_CODE='project-role'"));
        env.assertCounters(7, 2); env.assertSentinels();
    }

    @Test
    void restorePreservesProjectRoleAndPowerValuesWithoutEnumOrTargetReadinessRules() {
        Environment env = new Environment();
        env.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('raw-role','Historical role','Z','tenant','B')");
        env.jdbc.update("insert into F_ROLE_POWER(ROLE_CODE,OPT_API_ID,POWER_TYPE,OPT_SCOPE_CODES) values('raw-role','missing-target','Q','raw scopes')");
        TypedKey role = key("role", "roleCode", "raw-role");
        TypedKey power = TypedKey.of("role", JSONObject.of("roleCode", "raw-role", "optApiId", "missing-target"));
        ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            Assertions.assertTrue(ProjectArchiveIO.decodeDefinitions(source).stream().anyMatch(row -> power.key().equals(row.sourceKey())));
            env.jdbc.update("update F_ROLE_INFO set ROLE_NAME='Current role',ROLE_TYPE='S' where ROLE_CODE='raw-role'");
            env.jdbc.update("update F_ROLE_POWER set POWER_TYPE='A',OPT_SCOPE_CODES='current scopes' where ROLE_CODE='raw-role'");
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            Assertions.assertFalse(env.targets.loadNativeTargets(env.application(), List.of(power)).get(power).authorized());
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
            Assertions.assertEquals(Decision.UPDATE, decision(plan, role)); Assertions.assertEquals(Decision.UPDATE, decision(plan, power));
            env.apply(plan);
            Assertions.assertEquals("Z", env.roles.getObjectById("raw-role").getRoleType());
            Assertions.assertEquals("Historical role", env.roles.getObjectById("raw-role").getRoleName());
            Assertions.assertEquals("Q", env.powers.getObjectById(power.key()).getPowerType());
            Assertions.assertEquals("raw scopes", env.powers.getObjectById(power.key()).getOptScopeCodes());
            var frozen = ProjectArchiveIO.decodeDefinitions(ProjectRestoreAppliedArchiveSupport.read(env.operation()));
            Assertions.assertEquals("Q", frozen.stream().filter(row -> power.key().equals(row.sourceKey())).findFirst().orElseThrow().body().getString("powerType"));
            env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void restoreCanCreateFrozenProjectRoleAndPowerTogetherWithoutAuthorizingForeignOrSharedRoleKeys() {
        Environment env = new Environment();
        TypedKey role = key("role", "roleCode", "raw-role");
        TypedKey power = TypedKey.of("role", JSONObject.of("roleCode", "raw-role", "optApiId", "missing-target"));
        List<ProjectImportDefinition> source = List.of(
                ProjectImportDefinition.of("role", role.key(), "CURRENT", null, "PROJECT", null,
                        JSONObject.of("roleCode", "raw-role", "applicationId", "B", "topUnit", "tenant", "roleName", "Raw role", "roleType", "Z")),
                ProjectImportDefinition.of("role", power.key(), "CURRENT", null, "PROJECT", null,
                        JSONObject.of("roleCode", "raw-role", "optApiId", "missing-target", "powerType", "Q")));
        Assertions.assertTrue(env.targets.loadRestoreNativeTargets(env.application(), List.of(role, power), source, false).get(power).authorized());
        for (String foreignColumn : List.of("APPLICATION_ID", "TOP_UNIT")) {
            env.jdbc.update("delete from F_ROLE_INFO where ROLE_CODE='raw-role'");
            env.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('raw-role','Foreign role','Z','tenant','B')");
            env.jdbc.update("update F_ROLE_INFO set " + foreignColumn + "='foreign' where ROLE_CODE='raw-role'");
            Assertions.assertFalse(env.targets.loadRestoreNativeTargets(env.application(), List.of(role, power), source, false).get(power).authorized());
        }
        env.jdbc.update("update F_ROLE_INFO set APPLICATION_ID=null,TOP_UNIT='tenant',ROLE_TYPE='D' where ROLE_CODE='raw-role'");
        Assertions.assertFalse(env.targets.loadRestoreNativeTargets(env.application(), List.of(role, power), source, false).get(power).authorized());
        env.jdbc.update("delete from F_ROLE_INFO where ROLE_CODE='raw-role'");
        env.jdbc.execute("alter table F_ROLE_INFO alter column ROLE_CODE varchar_ignorecase(64)");
        env.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('RAW-ROLE','Foreign collation key','Z','tenant','foreign')");
        Assertions.assertFalse(env.targets.loadRestoreNativeTargets(env.application(), List.of(role, power), source, false).get(power).authorized());
        env.jdbc.update("delete from F_ROLE_INFO where ROLE_CODE='RAW-ROLE'");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            List<SnapshotDefinition> current = env.currentDefinitions(), desired = new ArrayList<>(current);
            for (ProjectImportDefinition row : source) desired.add(snapshot("role", row.sourceKey().key(), row.state(), row.body()));
            FrozenPlan plan = env.register(env.restore.prepare("B", env.capture(1, desired), env.capture(7, current), env.user));
            env.apply(plan);
            Assertions.assertEquals("Z", env.roles.getObjectById("raw-role").getRoleType());
            Assertions.assertEquals("Q", env.powers.getObjectById(power.key()).getPowerType());
            env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void restoreChecksIncomingPermissionTargetOwnershipWhenPowerTypeChanges() {
        Environment env = new Environment(); env.addApiDraft();
        env.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('project-role','Project role','S','tenant','B')");
        env.jdbc.update("insert into F_ROLE_POWER(ROLE_CODE,OPT_API_ID,POWER_TYPE) values('project-role','original-api','A')");
        env.jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('original-api','foreign','Foreign module','O')");
        TypedKey power = TypedKey.of("role", JSONObject.of("roleCode", "project-role", "optApiId", "original-api"));
        ProjectImportDefinition source = ProjectImportDefinition.of("role", power.key(), "CURRENT", null, "PROJECT", null,
                JSONObject.of("roleCode", "project-role", "optApiId", "original-api", "powerType", "M"));
        Assertions.assertTrue(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(), false).get(power).authorized());
        Assertions.assertFalse(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(source), false).get(power).authorized());
        Assertions.assertEquals("A", env.powers.getObjectById(power.key()).getPowerType()); env.assertSentinels();
    }

    @Test
    void sharedRolePermissionsRequireAnOwnedWritableTargetAndCannotUseAnUnwrittenPublishedSource() {
        Environment env = new Environment(); env.addApiDraft();
        env.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT) values('shared-role','Tenant role','D','tenant')");
        TypedKey power = TypedKey.of("role", JSONObject.of("roleCode", "shared-role", "optApiId", "original-api"));
        ProjectImportDefinition permission = ProjectImportDefinition.of("role", power.key(), "CURRENT", null, "PROJECT", null,
                JSONObject.of("roleCode", "shared-role", "optApiId", "original-api", "powerType", "A"));
        JSONObject apiBody = ProjectImportNativeKeys.entity(env.apiDrafts.getObjectById("original-api"));
        ProjectImportDefinition draft = ProjectImportDefinition.of("api", JSONObject.of("optApiId", "original-api"), "DRAFT", "0", "PROJECT", "api", apiBody);
        ProjectImportDefinition formal = ProjectImportDefinition.of("api", JSONObject.of("optApiId", "original-api"), "PUBLISHED", "formal", "PROJECT", "api", apiBody);
        Assertions.assertTrue(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(permission), false).get(power).authorized());
        env.jdbc.update("update F_ROLE_INFO set APPLICATION_ID='' where ROLE_CODE='shared-role'");
        Assertions.assertTrue(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(permission), false).get(power).authorized());
        env.apiDrafts.deleteObjectById("original-api");
        Assertions.assertFalse(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(permission), false).get(power).authorized());
        Assertions.assertFalse(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(permission, formal), false).get(power).authorized());
        Assertions.assertTrue(env.targets.loadRestoreNativeTargets(env.application(), List.of(power), List.of(permission, draft), false).get(power).authorized());
        env.assertCounters(7, 2); env.assertSentinels();
    }

    @Test
    void restoreRechecksActualRoleOwnershipUnderTheApplyLocks() {
        Environment env = new Environment();
        env.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('raw-role','Historical role','Z','tenant','B')");
        env.jdbc.update("insert into F_ROLE_POWER(ROLE_CODE,OPT_API_ID,POWER_TYPE) values('raw-role','missing-target','Q')");
        ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            env.jdbc.update("update F_ROLE_INFO set ROLE_NAME='Current role' where ROLE_CODE='raw-role'");
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
            env.jdbc.update("update F_ROLE_INFO set APPLICATION_ID='foreign' where ROLE_CODE='raw-role'");
            Assertions.assertThrows(ObjectException.class, () -> env.apply(plan));
            Assertions.assertEquals("foreign", env.roles.getObjectById("raw-role").getApplicationId());
            Assertions.assertEquals("Current role", env.roles.getObjectById("raw-role").getRoleName());
            env.assertCounters(7, 2); env.assertSentinels();
        }
    }

    @Test
    void restoreKeepsRawWorkspaceReferencesAndUnindexedDraftsWithoutCommonModuleReadiness() {
        Environment env = new Environment(); env.addPageDraft();
        env.jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('second-common','B','Another common','C')");
        ApplicationDocument workspace = env.documents.getObjectById(ApplicationDocument.buildSingletonDocId("B", "workspace"));
        JSONObject content = JSON.parseObject(workspace.getDocContent());
        JSONArray rawNodes = JSONArray.of(
                JSONObject.of("id", "formal-node", "type", "file", "name", "Formal.page.json", "remoteId", "formal-sentinel", "docType", "page"),
                JSONObject.of("id", "missing-node", "type", "file", "name", "Missing.api.json", "remoteId", "missing-api", "docType", "api"));
        content.getJSONObject("fileTree").put("nodes", rawNodes); workspace.setDocContent(content.toJSONString()); env.documents.mergeObject(workspace);
        ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            env.jdbc.update("update F_PAGE_DRAFT set PAGE_NAME='Current page' where PAGE_ID='original-page'");
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            Assertions.assertThrows(ObjectException.class, () -> env.targets.loadNativeTargets(env.application(), List.of(key("module", "moduleId", "second-common"))));
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
            env.apply(plan);
            Assertions.assertEquals(2, env.workspace().getJSONObject("fileTree").getJSONArray("nodes").size());
            Assertions.assertEquals("formal-sentinel", env.workspace().getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(0).getString("remoteId"));
            Assertions.assertEquals("missing-api", env.workspace().getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(1).getString("remoteId"));
            Assertions.assertEquals(1, env.count("F_PAGE_DRAFT", "PAGE_ID='original-page'"));
            env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void ownedDocumentRestoresRawMarkdownAndMissingModuleWhileImportOwnershipStaysStrict() {
        Environment env = new Environment();
        String raw = "# 原样文档\r\n\r\n引用尚未完成的模块，不转换正文。\r\n";
        ApplicationDocument document = new ApplicationDocument(); document.setDocId("original-dangling-document");
        document.setApplicationId("B"); document.setModuleId("missing-historical-module"); document.setDocType("plan");
        document.setDocName("Historical plan"); document.setDocContent(raw); env.documents.saveNewObject(document);
        ApplicationDocument workspace = env.documents.getObjectById(ApplicationDocument.buildSingletonDocId("B", "workspace"));
        JSONObject content = JSON.parseObject(workspace.getDocContent());
        content.getJSONObject("fileTree").getJSONArray("nodes").add(JSONObject.of("id", "dangling-document-node", "parentId", "current-directory",
                "type", "file", "docType", "plan", "name", "Historical plan.md", "remoteId", document.getDocId()));
        workspace.setDocContent(content.toJSONString()); env.documents.mergeObject(workspace);
        ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            env.jdbc.update("update F_APPLICATION_DOCUMENT set MODULE_ID='missing-current-module',DOC_CONTENT=? where DOC_ID=?", "Current document", document.getDocId());
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            TypedKey key = key("document", "docId", document.getDocId());
            Assertions.assertFalse(env.targets.loadNativeTargets(env.application(), List.of(key)).get(key).authorized());
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
            env.apply(plan);
            ApplicationDocument restored = env.documents.getObjectById(document.getDocId());
            Assertions.assertEquals(raw, restored.getDocContent());
            Assertions.assertEquals("missing-historical-module", restored.getModuleId());
            Assertions.assertEquals("B", restored.getApplicationId());
            env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void restoreDocumentOwnershipStillRejectsAnActualForeignApplicationRow() {
        Environment env = new Environment();
        ApplicationDocument document = new ApplicationDocument(); document.setDocId("foreign-collision-document");
        document.setApplicationId("B"); document.setModuleId("missing-module"); document.setDocType("plan");
        document.setDocName("Owned source document"); document.setDocContent("# 原文\r\n"); env.documents.saveNewObject(document);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage source = env.snapshotCollector().capture("B", new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
            env.jdbc.update("update F_APPLICATION_DOCUMENT set APPLICATION_ID='foreign' where DOC_ID=?", document.getDocId());
            ObjectException rejected = Assertions.assertThrows(ObjectException.class, () -> env.restore.prepare("B", source, source, env.user));
            Assertions.assertEquals("ORIGINAL_KEY_OCCUPIED", blockedCode(rejected));
            Assertions.assertEquals("foreign", env.documents.getObjectById(document.getDocId()).getApplicationId());
            Assertions.assertEquals("# 原文\r\n", env.documents.getObjectById(document.getDocId()).getDocContent());
            env.assertCounters(7, 2); env.assertSentinels();
        }
    }

    @Test
    void ownedPageDraftRestoresWithNullTenantPublishedBaselineAndKeepsTheFormalRowUnchanged() {
        for (String draftTenant : Arrays.asList("tenant", null)) {
            Environment env = new Environment(); env.addPageDraft();
            env.jdbc.update("update F_PAGE_DRAFT set MODULE_ID=null,TOP_UNIT=? where PAGE_ID='original-page'", draftTenant);
            PageDefine published = new PageDefine(); published.setPageId("original-page"); published.setApplicationId("B");
            published.setPageName("Actual published baseline"); published.setTopUnit(null); published.setModuleId(null);
            published.setPageDefinition(JSONObject.of("formal", true, "nullable", null)); env.pages.saveNewObject(published);
            ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
            try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
                // Capture initializes provenance; restoring a draft must not alter the formal row afterwards.
                JSONObject formalBefore = ProjectImportNativeKeys.entity(env.pages.getObjectById("original-page"));
                TypedKey key = key("page", "pageId", "original-page");
                var strict = env.targets.loadNativeTargets(env.application(), List.of(key)).get(key);
                Assertions.assertEquals(2, strict.definitions().size()); Assertions.assertFalse(strict.authorized());
                env.jdbc.update("update F_PAGE_DRAFT set PAGE_DEFINITION=? where PAGE_ID='original-page'", "{\"current\":true}");
                ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
                FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
                env.apply(plan);
                PageDraft restored = env.pageDrafts.getObjectById("original-page");
                Assertions.assertEquals(env.originalPageDefinition(), restored.getPageDefinition());
                Assertions.assertEquals("B", restored.getApplicationId()); Assertions.assertEquals(draftTenant, restored.getTopUnit());
                Assertions.assertNull(restored.getModuleId());
                Assertions.assertEquals(formalBefore, ProjectImportNativeKeys.entity(env.pages.getObjectById("original-page")));
                env.assertCounters(8, 3); env.assertSentinels();
            }
        }
    }

    @Test
    void restoreStillRejectsExplicitForeignTenantInAnActualPublishedBaselineWithOwnedDraft() {
        Environment env = new Environment(); env.addPageDraft();
        env.jdbc.update("update F_PAGE_DRAFT set MODULE_ID=null where PAGE_ID='original-page'");
        PageDefine published = new PageDefine(); published.setPageId("original-page"); published.setApplicationId("B");
        published.setPageName("Actual published baseline"); published.setPageDefinition(JSONObject.of("formal", true));
        env.pages.saveNewObject(published);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage source = env.snapshotCollector().capture("B", new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
            env.jdbc.update("update F_PAGE_DEFINE set TOP_UNIT='foreign' where PAGE_ID='original-page'");
            ObjectException rejected = Assertions.assertThrows(ObjectException.class, () -> env.restore.prepare("B", source, source, env.user));
            Assertions.assertEquals("ORIGINAL_KEY_OCCUPIED", blockedCode(rejected));
            Assertions.assertEquals("foreign", env.pages.getObjectById("original-page").getTopUnit());
            Assertions.assertEquals(env.originalPageDefinition(), env.pageDrafts.getObjectById("original-page").getPageDefinition());
            env.assertCounters(7, 2); env.assertSentinels();
        }
    }
    private static final TypedKey UPDATED = key("module", "moduleId", "original-update");
    private static final TypedKey REMOVED = key("module", "moduleId", "original-remove");
    private static final TypedKey CREATED = key("module", "moduleId", "original-create");

    @Test
    void storedPageJsonTextsExportAsPrettyObjectsWithoutRewritingDatabaseAndRoundTripZipGit() throws Exception {
        Environment env = new Environment(); env.addPageDraft();
        String source = "export default () => <div>原生正文</div>;\r\n// source-page\r\n";
        String module = "export const value = null;\r\n";
        String desktop = "{\r\n \"config\": {\"type\":\"react-page\",\"source\":" + JSON.toJSONString(source)
                + ",\"modules\":{\"./main.tsx\":" + JSON.toJSONString(module) + "}},\"nullable\":null\r\n}";
        String mobile = "{\r\n \"body\":{\"componentName\":\"Text\",\"text\":\"移动正文\"},\"nullable\":null\r\n}";
        String structure = "{\r\n \"state\":{\"initial\":null},\"script\":\"return 'original-page';\\r\\n\"\r\n}";
        env.jdbc.update("update F_PAGE_DRAFT set PAGE_DEFINITION=?,APP_PAGE_DEFINITION=?,DATA_STRUCTURE=?,SOURCE_ID='existing-lineage' where PAGE_ID='original-page'", desktop, mobile, structure);
        env.jdbc.update("update F_PAGE_DEFINE set PAGE_DEFINITION=?,APP_PAGE_DEFINITION=?,DATA_STRUCTURE=?,PUBLISH_TIME=? where PAGE_ID='formal-sentinel'", desktop, mobile, structure, new Date(1_700_000_000_000L));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage archive = env.snapshotCollector().capture("B", new ProjectSnapshotRequest(
                    ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
            ProjectArchivePackage zipped = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive));
            List<ProjectArchiveIO.DecodedDefinition> pageBodies = ProjectArchiveIO.decodeDefinitions(zipped).stream()
                    .filter(row -> "page".equals(row.objectKey().getString("kind"))).toList();
            Assertions.assertEquals(1, pageBodies.size());
            Assertions.assertTrue(pageBodies.stream().allMatch(row -> "DRAFT".equals(row.state())
                    && "original-page".equals(row.sourceKey().getString("pageId"))));
            for (ProjectArchiveIO.DecodedDefinition definition : pageBodies) {
                JSONObject body = definition.body();
                for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure"))
                    Assertions.assertInstanceOf(JSONObject.class, body.get(field));
                Assertions.assertEquals(JSON.parseObject(desktop), body.getJSONObject("pageDefinition"));
                Assertions.assertEquals(JSON.parseObject(mobile), body.getJSONObject("appPageDefinition"));
                Assertions.assertEquals(JSON.parseObject(structure), body.getJSONObject("dataStructure"));
                JSONObject config = body.getJSONObject("pageDefinition").getJSONObject("config");
                Assertions.assertEquals(source, config.getString("source"));
                Assertions.assertEquals(module, config.getJSONObject("modules").getString("./main.tsx"));
                Assertions.assertTrue(body.getJSONObject("pageDefinition").containsKey("nullable"));
                Assertions.assertTrue(body.getJSONObject("dataStructure").getJSONObject("state").containsKey("initial"));
                if ("original-page".equals(body.getString("pageId"))) Assertions.assertEquals("existing-lineage", body.getString("sourceId"));
            }
            Map<String, byte[]> gitFiles = ProjectArchiveIO.treeFiles(archive);
            for (Map.Entry<String, byte[]> entry : zipped.files().entrySet()) {
                Assertions.assertArrayEquals(gitFiles.get(entry.getKey()), entry.getValue());
                String formatted = new String(entry.getValue(), StandardCharsets.UTF_8);
                Object parsed = JSON.parse(formatted);
                if (!(parsed instanceof JSONObject body) || !body.containsKey("pageId")) continue;
                Assertions.assertEquals(JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue, JSONWriter.Feature.PrettyFormat), formatted);
                for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure"))
                    Assertions.assertTrue(java.util.regex.Pattern.compile("\"" + field + "\"\\s*:\\s*\\{\\R").matcher(formatted).find(), formatted);
            }
        }
        for (String table : List.of("F_PAGE_DRAFT", "F_PAGE_DEFINE")) {
            String id = table.equals("F_PAGE_DRAFT") ? "original-page" : "formal-sentinel";
            Assertions.assertEquals(desktop, env.jdbc.queryForObject("select PAGE_DEFINITION from " + table + " where PAGE_ID=?", String.class, id));
            Assertions.assertEquals(mobile, env.jdbc.queryForObject("select APP_PAGE_DEFINITION from " + table + " where PAGE_ID=?", String.class, id));
            Assertions.assertEquals(structure, env.jdbc.queryForObject("select DATA_STRUCTURE from " + table + " where PAGE_ID=?", String.class, id));
        }
        env.assertCounters(7, 2);
    }

    @Test
    void prepareAndApplyRestoreOriginalKeysOnceAndRebuildWorkspaceControls() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            FrozenPlan plan = env.prepareReplacement();
            String staticPath = ".locode/static/current.bin";
            byte[] currentStaticContent = {0, -1, 2};
            Mockito.when(env.staticAssets.capture(Mockito.any(ApplicationInfo.class), Mockito.same(env.user)))
                    .thenReturn(Map.of(staticPath, currentStaticContent));
            Assertions.assertEquals(Decision.UPDATE, decision(plan, UPDATED));
            Assertions.assertEquals(Decision.REMOVE, decision(plan, REMOVED));
            Assertions.assertEquals(Decision.CREATE, decision(plan, CREATED));
            Assertions.assertTrue(plan.bindings().stream().allMatch(value -> value.source().equals(value.target())));
            JSONObject result = env.apply(plan);
            Assertions.assertTrue(result.getBooleanValue("changed"));
            Assertions.assertEquals("8", result.getString("appliedRevision"));
            Assertions.assertEquals("3", result.getString("appliedGeneration"));
            env.assertCounters(8, 3);
            Assertions.assertEquals("Historical module", env.moduleName("original-update"));
            Assertions.assertEquals("Restored module", env.moduleName("original-create"));
            Assertions.assertEquals(0, env.count("F_MODULE_INFO", "MODULE_ID='original-remove'"));
            Assertions.assertEquals(3, env.count("F_MODULE_INFO", "APPLICATION_ID='B'"));
            Assertions.assertEquals("DB_APPLIED", env.phase());
            ProjectArchivePackage frozen = ProjectRestoreAppliedArchiveSupport.read(env.operation());
            assertCapturedModule(frozen, "Historical module", "8");
            Assertions.assertArrayEquals(currentStaticContent, frozen.files().get(staticPath));
            Mockito.verify(env.staticAssets, Mockito.never()).importFiles(Mockito.any(), Mockito.any(), Mockito.any());
            Assertions.assertEquals(frozen.manifest().getString("contentDigest"), result.getString("restoreContentDigest"));
            JSONObject workspace = env.workspace();
            JSONObject sync = workspace.getJSONObject("workspaceSync");
            Assertions.assertEquals("v2", sync.getString("mode"));
            Assertions.assertEquals("41", sync.getString("revision"));
            Assertions.assertEquals("41", sync.getString("minRetainedRevision"));
            Assertions.assertTrue(sync.getJSONArray("changes").isEmpty());
            Assertions.assertTrue(sync.getJSONArray("recentOperations").isEmpty());
            JSONObject node = workspace.getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(0);
            Assertions.assertEquals("restore-directory", node.getString("id"));
            Assertions.assertEquals("41", node.getString("nodeRevision"));
            Assertions.assertEquals("developer", node.getString("createdBy"));
            Assertions.assertNotEquals(123L, node.getLongValue("createdAt"));
            for (String field : List.of("outbox", "receipt", "archiveSources", "dirty", "syncStatus")) {
                Assertions.assertFalse(node.containsKey(field));
            }
            for (String field : List.of("outbox", "receipt", "archiveSources")) Assertions.assertFalse(workspace.containsKey(field));
            env.assertSentinels();
            Assertions.assertThrows(ObjectException.class, () -> env.apply(plan));
            env.assertCounters(8, 3);
        }
    }

    @Test
    void failureAfterNativeWritesCountersAndDbAppliedRollsBackEverythingAndAllowsTheOriginalPlan() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            FrozenPlan plan = env.prepareReplacement(); String originalWorkspace = env.workspace().toJSONString();
            env.failAfterJournal = true;
            Assertions.assertThrows(IllegalStateException.class, () -> env.apply(plan));
            env.assertCounters(7, 2);
            Assertions.assertEquals("Current module", env.moduleName("original-update"));
            Assertions.assertEquals("Remove this draft", env.moduleName("original-remove"));
            Assertions.assertEquals(0, env.count("F_MODULE_INFO", "MODULE_ID='original-create'"));
            Assertions.assertEquals(originalWorkspace, env.workspace().toJSONString());
            Assertions.assertEquals("ARTIFACT_READY", env.phase());
            Assertions.assertNull(env.operation().getCheckpointJson()); Assertions.assertNull(env.operation().getResultJson());
            env.assertSentinels();
            env.failAfterJournal = false; env.apply(plan); env.assertCounters(8, 3);
            Assertions.assertEquals("DB_APPLIED", env.phase());
        }
    }

    @Test
    void unchangedFullReplacementRecordsDbAppliedWithoutChangingCountersOrWorkspace() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage protection = env.capture(7, env.currentDefinitions());
            FrozenPlan plan = env.register(env.restore.prepare("B", protection, protection, env.user));
            Assertions.assertTrue(plan.changes().stream().allMatch(value -> value.decision() == Decision.REUSE));
            String before = env.workspace().toJSONString(); JSONObject result = env.apply(plan);
            Assertions.assertFalse(result.getBooleanValue("changed")); env.assertCounters(7, 2);
            Assertions.assertNull(env.jdbc.queryForObject("select SOURCE_ID from F_MODULE_INFO where MODULE_ID='original-update'", String.class), "No-op restore must not persist the export-only SOURCE_ID projection");
            Assertions.assertEquals("7", ProjectRestoreAppliedArchiveSupport.read(env.operation()).manifest().getString("captureRevision"));
            Assertions.assertEquals(before, env.workspace().toJSONString()); Assertions.assertEquals("DB_APPLIED", env.phase());
            env.assertSentinels();
        }
    }

    @Test
    void archivedWorkspaceControlsAloneCannotManufactureARestoreBusinessChange() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            List<SnapshotDefinition> current = env.currentDefinitions(); List<SnapshotDefinition> historical = new ArrayList<>();
            for (SnapshotDefinition row : current) {
                JSONObject body = JSON.parseObject(JSON.toJSONString(row.body(), com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
                if (row.kind().equals("document") && "workspace".equals(body.getString("docType"))) body.put("docContent", workspaceContent("current-directory", 999, true));
                historical.add(new SnapshotDefinition(row.kind(), row.sourceKey(), row.state(), row.version(), row.docType(), row.scope(), body));
            }
            FrozenPlan plan = env.register(env.restore.prepare("B", env.capture(1, historical), env.capture(7, current), env.user));
            Assertions.assertTrue(plan.changes().stream().allMatch(value -> value.decision() == Decision.REUSE));
            String before = env.workspace().toJSONString();
            Assertions.assertFalse(env.apply(plan).getBooleanValue("changed"));
            env.assertCounters(7, 2); Assertions.assertEquals(before, env.workspace().toJSONString());
            Assertions.assertEquals("DB_APPLIED", env.phase()); env.assertSentinels();
        }
    }

    @Test
    void frozenNullSourceIdentityRemainsOriginalAndEquivalentToCurrentProtectionProjection() throws Exception {
        Environment env = new Environment(); List<SnapshotDefinition> nativeRows = env.currentDefinitions();
        ApplicationInfo historical = env.application(); historical.setProjectRevision(1L);
        JSONObject document = nativeRows.stream().filter(row -> "document".equals(row.kind()) && "workspace".equals(row.body().getString("docType"))).findFirst().orElseThrow().body();
        LoadedProject loaded = new LoadedProject(historical, JSON.parseObject(document.getString("docContent")).getJSONObject("fileTree"), nativeRows, new JSONArray());
        // Materialize the same frozen-definition path used for stored archives, before export-only supplementation.
        ProjectArchivePackage original = ReflectionTestUtils.invokeMethod(new ProjectSnapshotManagerImpl(), "assemble", loaded,
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "snapshot-author", true, null, Map.of());
        Assertions.assertNotNull(original); ProjectArchiveIO.validate(original);
        byte[] originalBytes = ProjectArchiveIO.writeZip(original);
        Assertions.assertNull(ProjectArchiveIO.decodeDefinitions(original).stream().filter(row -> UPDATED.key().equals(row.sourceKey())).findFirst().orElseThrow().body().get("sourceId"));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            FrozenPlan plan = env.register(env.restore.prepare("B", original, env.capture(7, nativeRows), env.user));
            Assertions.assertTrue(plan.changes().stream().allMatch(value -> value.decision() == Decision.REUSE));
            Assertions.assertFalse(env.apply(plan).getBooleanValue("changed")); env.assertCounters(7, 2);
            Assertions.assertArrayEquals(originalBytes, ProjectArchiveIO.writeZip(original), "Restore must retain the stored archive bytes");
            Assertions.assertNull(env.jdbc.queryForObject("select SOURCE_ID from F_MODULE_INFO where MODULE_ID='original-update'", String.class)); env.assertSentinels();
        }
    }

    @Test
    void explicitSourceIdentityStillParticipatesInProtectionAndLockedTargetDriftProofs() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            List<SnapshotDefinition> current = env.currentDefinitions(); ProjectArchivePackage protection = env.capture(7, current);
            env.jdbc.update("update F_MODULE_INFO set SOURCE_ID='different-lineage' where MODULE_ID='original-update'");
            ObjectException protectionDrift = Assertions.assertThrows(ObjectException.class, () -> env.restore.prepare("B", protection, protection, env.user));
            Assertions.assertEquals("PROTECTION_CONTENT_CHANGED", blockedCode(protectionDrift));
            env.jdbc.update("update F_MODULE_INFO set SOURCE_ID=null where MODULE_ID='original-update'");
            FrozenPlan plan = env.prepareReplacement();
            // Even semantically equivalent null -> own ID changes must invalidate the exact frozen native proof.
            env.jdbc.update("update F_MODULE_INFO set SOURCE_ID='original-update' where MODULE_ID='original-update'");
            ObjectException lockedDrift = Assertions.assertThrows(ObjectException.class, () -> env.apply(plan));
            Assertions.assertEquals("TARGET_CONTENT_CHANGED", blockedCode(lockedDrift));
            Assertions.assertEquals("Current module", env.moduleName("original-update")); Assertions.assertEquals(0, env.count("F_MODULE_INFO", "MODULE_ID='original-create'"));
            env.assertCounters(7, 2); Assertions.assertEquals("ARTIFACT_READY", env.phase()); env.assertSentinels();
        }
    }

    @Test
    void actualSnapshotApiReceiptsAndPublicationDateMatchTheCurrentNativeProtection() throws Exception {
        Environment env = new Environment(); env.addApiDraft();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
            var archived = ProjectArchiveIO.decodeDefinitions(protection).stream().filter(row -> "api".equals(row.objectKey().getString("kind"))
                    && "original-api".equals(row.sourceKey().getString("optApiId")) && "DRAFT".equals(row.state())).findFirst().orElseThrow();
            Assertions.assertFalse(archived.body().containsKey("lastRunTime")); Assertions.assertFalse(archived.body().containsKey("nextRunTime"));
            Assertions.assertNotNull(archived.body().get("publishTime"));
            byte[] frozen = ProjectArchiveIO.writeZip(protection);
            FrozenPlan plan = env.register(env.restore.prepare("B", protection, protection, env.user));
            Assertions.assertEquals(Decision.REUSE, decision(plan, key("api", "optApiId", "original-api")));
            Assertions.assertFalse(env.apply(plan).getBooleanValue("changed")); env.assertCounters(7, 2);
            Assertions.assertEquals(new Date(1_700_000_001_000L), env.apiDrafts.getObjectById("original-api").getLastRunTime());
            Assertions.assertEquals(new Date(1_700_000_002_000L), env.apiDrafts.getObjectById("original-api").getNextRunTime());
            Assertions.assertArrayEquals(frozen, ProjectArchiveIO.writeZip(protection)); env.assertSentinels();
        }
    }

    @Test
    void actualSnapshotExplicitNullDraftColumnsSurvivePrepareApplyAndDurableCapture() throws Exception {
        Environment env = new Environment(); env.addApiDraft(); env.addPageDraft();
        OptApiDraft originalApi = env.apiDrafts.getObjectById("original-api"); originalApi.setPublishTime(null);
        originalApi.setDataOptDescJson(JSONObject.of("nodes", new JSONArray(), "links", new JSONArray(), "nativeText", "source正文".repeat(500)));
        env.apiDrafts.updateObject(List.of("publishTime", "dataOptDescJson"), originalApi);
        JSONObject nativeExtProps = JSONObject.of("nestedNull", null, "nestedMap", JSONObject.of("leaf", null),
                "array", JSONArray.of(JSONObject.of("leaf", null), null));
        env.jdbc.update("update F_OPT_API_DRAFT set EXT_PROPS=? where OPT_API_ID='original-api'",
                JSON.toJSONString(nativeExtProps, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            byte[] sourceBytes = ProjectArchiveIO.writeZip(source);
            for (String kind : List.of("page", "api")) {
                var definition = ProjectArchiveIO.decodeDefinitions(source).stream()
                        .filter(row -> kind.equals(row.objectKey().getString("kind")) && "DRAFT".equals(row.state())).findFirst().orElseThrow();
                Assertions.assertTrue(definition.body().containsKey("publishTime")); Assertions.assertNull(definition.body().get("publishTime"));
            }
            OptApiDraft api = env.apiDrafts.getObjectById("original-api");
            api.setPublishTime(new Date(1_700_000_030_000L)); api.setOptDesc("Later API design");
            api.setDataOptDescJson(JSONObject.of("nodes", new JSONArray(), "links", new JSONArray(), "current", true));
            api.setExtProps(JSONObject.of("current", true)); api.setSchemaProps(JSONObject.of("current", true)); api.setFakeData("Later fake data");
            env.apiDrafts.updateObject(api);
            PageDraft page = env.pageDrafts.getObjectById("original-page");
            page.setPublishTime(new Date(1_700_000_030_000L)); page.setPageDefinition(JSONObject.of("current", true));
            page.setAppPageDefinition(JSONObject.of("currentMobile", true)); page.setDataStructure(JSONObject.of("currentStructure", true));
            env.pageDrafts.updateObject(page);
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
            Assertions.assertEquals(Decision.UPDATE, decision(plan, key("page", "pageId", "original-page")));
            Assertions.assertEquals(Decision.UPDATE, decision(plan, key("api", "optApiId", "original-api")));
            env.apply(plan); env.assertCounters(8, 3);
            PageDraft restoredPage = env.pageDrafts.getObjectById("original-page");
            Assertions.assertNull(restoredPage.getPublishTime()); Assertions.assertNull(restoredPage.getAppPageDefinition());
            Assertions.assertNull(restoredPage.getDataStructure()); Assertions.assertEquals(env.originalPageDefinition(), restoredPage.getPageDefinition());
            OptApiDraft restoredApi = env.apiDrafts.getObjectById("original-api");
            Assertions.assertNull(restoredApi.getPublishTime()); Assertions.assertEquals(nativeExtProps, restoredApi.getExtProps());
            Assertions.assertNull(restoredApi.getSchemaProps()); Assertions.assertNull(restoredApi.getFakeData());
            Assertions.assertEquals("Original design", restoredApi.getOptDesc());
            Assertions.assertEquals(originalApi.getDataOptDescJson(), restoredApi.getDataOptDescJson());
            Assertions.assertEquals(new Date(1_700_000_001_000L), restoredApi.getLastRunTime());
            Assertions.assertEquals(new Date(1_700_000_002_000L), restoredApi.getNextRunTime());
            Assertions.assertEquals("original-page", restoredPage.getPageId()); Assertions.assertEquals("original-api", restoredApi.getOptApiId());
            Assertions.assertEquals("B", restoredPage.getApplicationId()); Assertions.assertEquals("B", restoredApi.getApplicationId());
            Assertions.assertEquals("original-update", restoredPage.getModuleId()); Assertions.assertEquals("original-update", restoredApi.getModuleId());
            ProjectArchivePackage applied = ProjectRestoreAppliedArchiveSupport.read(env.operation());
            for (String kind : List.of("page", "api")) {
                var definition = ProjectArchiveIO.decodeDefinitions(applied).stream()
                        .filter(row -> kind.equals(row.objectKey().getString("kind")) && "DRAFT".equals(row.state())).findFirst().orElseThrow();
                Assertions.assertTrue(definition.body().containsKey("publishTime")); Assertions.assertNull(definition.body().get("publishTime"));
            }
            Assertions.assertArrayEquals(sourceBytes, ProjectArchiveIO.writeZip(source), "The frozen native source bytes must remain intact");
            Assertions.assertEquals("DB_APPLIED", env.phase()); env.assertSentinels();
        }
    }

    @Test
    void omittedSourceDraftColumnsPreserveCurrentNativeValuesThroughPrepareAndApply() throws Exception {
        Environment env = new Environment(); env.addApiDraft();
        OptApiDraft current = env.apiDrafts.getObjectById("original-api"); current.setOptStatus("F"); current.setLogLevel(7);
        current.setDataOptDescJson(JSONObject.of("nodes", new JSONArray(), "links", new JSONArray(), "preserved", true));
        current.setExtProps(JSONObject.of("preservedOptional", true));
        env.apiDrafts.updateObject(current);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
            List<SnapshotDefinition> desired = new ArrayList<>();
            for (var row : ProjectArchiveIO.decodeDefinitions(protection)) {
                JSONObject body = row.body(); String kind = row.objectKey().getString("kind");
                if (Set.of("directory", "file-node").contains(kind)) continue; // assemble derives these from the native workspace.
                if ("api".equals(kind) && "DRAFT".equals(row.state())) {
                    for (String field : List.of("publishTime", "extProps", "optStatus", "logLevel")) body.remove(field);
                    body.put("optName", "Restored name");
                }
                desired.add(new SnapshotDefinition(kind, row.sourceKey(), row.state(), row.version(),
                        "api".equals(kind) ? "api" : row.docType(), row.scope(), body));
            }
            ProjectArchivePackage source = env.capture(1, desired);
            Assertions.assertFalse(source.manifest().getJSONObject("coverage").getJSONArray("diagnostics").stream()
                    .anyMatch(value -> "ERROR".equals(((JSONObject) value).getString("severity"))), source.manifest().getJSONObject("coverage").toJSONString());
            byte[] frozen = ProjectArchiveIO.writeZip(source);
            env.apply(env.register(env.restore.prepare("B", source, protection, env.user)));
            OptApiDraft actual = env.apiDrafts.getObjectById("original-api");
            Assertions.assertEquals("Restored name", actual.getOptName()); Assertions.assertEquals(current.getPublishTime(), actual.getPublishTime());
            Assertions.assertEquals(current.getDataOptDescJson(), actual.getDataOptDescJson());
            Assertions.assertEquals(current.getExtProps(), actual.getExtProps());
            Assertions.assertEquals("F", actual.getOptStatus()); Assertions.assertEquals(7, actual.getLogLevel());
            Assertions.assertArrayEquals(frozen, ProjectArchiveIO.writeZip(source)); env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void nativeFingerprintAndLockedApplyBothRejectNestedNullOnlyDrift() {
        Environment env = new Environment(); env.addApiDraft(); TypedKey apiKey = key("api", "optApiId", "original-api");
        String nativeJson = "{\"nestedNull\":null,\"map\":{\"leaf\":null},\"array\":[{\"leaf\":null},null]}";
        env.jdbc.update("update F_OPT_API_DRAFT set EXT_PROPS=? where OPT_API_ID='original-api'", nativeJson);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
            ProjectArchivePackage source = env.snapshotCollector().capture("B", request, env.user);
            env.jdbc.update("update F_OPT_API_DRAFT set OPT_DESC='Later API design' where OPT_API_ID='original-api'");
            ProjectArchivePackage protection = env.snapshotCollector().capture("B", request, env.user);
            FrozenPlan plan = env.register(env.restore.prepare("B", source, protection, env.user));
            Assertions.assertEquals(Decision.UPDATE, decision(plan, apiKey));
            String originalFingerprint = env.targets.loadNativeTargets(env.application(), List.of(apiKey)).get(apiKey).contentDigest();
            env.jdbc.update("update F_OPT_API_DRAFT set EXT_PROPS=? where OPT_API_ID='original-api'", "{\"map\":{},\"array\":[{},null]}");
            Assertions.assertNotEquals(originalFingerprint, env.targets.loadNativeTargets(env.application(), List.of(apiKey)).get(apiKey).contentDigest(),
                    "The native fingerprint must retain explicit nested nulls as well as the locked Restore guard");
            ObjectException drift = Assertions.assertThrows(ObjectException.class, () -> env.apply(plan));
            Assertions.assertEquals("TARGET_CONTENT_CHANGED", blockedCode(drift));
            Assertions.assertEquals("Later API design", env.apiDrafts.getObjectById("original-api").getOptDesc());
            Assertions.assertEquals("ARTIFACT_READY", env.phase()); env.assertCounters(7, 2); env.assertSentinels();
        }
    }

    @Test
    void apiBusinessProjectionStillRejectsNativeDesignAndSourceIdentityDriftAtApply() {
        for (String mutation : List.of("OPT_DESC='Concurrent design edit'", "SOURCE_ID='changed-origin-api'")) {
            Environment env = new Environment(); env.addApiDraft();
            try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                ProjectArchivePackage protection = env.snapshotCollector().capture("B", new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                        ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
                FrozenPlan plan = env.register(env.restore.prepare("B", protection, protection, env.user));
                env.jdbc.update("update F_OPT_API_DRAFT set " + mutation + " where OPT_API_ID='original-api'");
                ObjectException drift = Assertions.assertThrows(ObjectException.class, () -> env.apply(plan));
                Assertions.assertEquals("TARGET_CONTENT_CHANGED", blockedCode(drift)); env.assertCounters(7, 2);
                Assertions.assertEquals("ARTIFACT_READY", env.phase());
                Assertions.assertEquals(new Date(1_700_000_001_000L), env.apiDrafts.getObjectById("original-api").getLastRunTime());
                Assertions.assertEquals(new Date(1_700_000_002_000L), env.apiDrafts.getObjectById("original-api").getNextRunTime());
                env.assertSentinels();
            }
        }
    }

    @Test
    void prepareRejectsProtectionDriftAndApplyRejectsTargetDriftBeforeAnyWrite() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            List<SnapshotDefinition> original = env.currentDefinitions(); ProjectArchivePackage protection = env.capture(7, original);
            env.jdbc.update("update F_MODULE_INFO set MODULE_NAME='Human edit' where MODULE_ID='original-update'");
            Assertions.assertThrows(ObjectException.class, () -> env.restore.prepare("B", env.capture(1, original), protection, env.user));
            env.jdbc.update("update F_MODULE_INFO set MODULE_NAME='Current module' where MODULE_ID='original-update'");
            FrozenPlan plan = env.prepareReplacement();
            env.jdbc.update("update F_MODULE_INFO set MODULE_NAME='Human edit' where MODULE_ID='original-update'");
            Assertions.assertThrows(ObjectException.class, () -> env.apply(plan));
            env.assertCounters(7, 2); Assertions.assertEquals("ARTIFACT_READY", env.phase());
            Assertions.assertEquals(0, env.count("F_MODULE_INFO", "MODULE_ID='original-create'")); env.assertSentinels();
        }
    }

    @Test
    void realUserRoleAssignmentBlocksRoleRemovalWithoutDeletingRuntimeAssignment() {
        Environment env = new Environment();
        env.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('assigned-role','Assigned','S','tenant','B')");
        env.jdbc.update("insert into F_USER_ROLE(USER_CODE,ROLE_CODE,TOP_UNIT) values('runtime-user','assigned-role','tenant')");
        TypedKey role = key("role", "roleCode", "assigned-role");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> env.writer.assertSafeChanges(env.application(), List.of(new Change(role, Decision.REMOVE, "0".repeat(64))), Map.of(), env.user, false));
            Assertions.assertEquals(1, env.count("F_ROLE_INFO", "ROLE_CODE='assigned-role'"));
            Assertions.assertEquals(1, env.count("F_USER_ROLE", "ROLE_CODE='assigned-role'")); env.assertSentinels();
        }
    }

    @Test
    void actualFormalPageReferenceBlocksModuleRemovalWhileOrdinaryDraftRemovalIsAllowed() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> env.writer.assertSafeChanges(env.application(), List.of(new Change(UPDATED, Decision.REMOVE, "0".repeat(64))), Map.of(), env.user, false));
            Assertions.assertDoesNotThrow(() -> env.writer.assertSafeChanges(env.application(), List.of(new Change(REMOVED, Decision.REMOVE, "0".repeat(64))), Map.of(), env.user, false));
            Assertions.assertEquals("Current module", env.moduleName("original-update")); env.assertSentinels();
        }
    }

    @Test
    void actualSharedResourceBindingBlocksTableDraftReplacement() {
        Environment env = new Environment(); env.addTable(true);
        TypedKey table = key("table", "tableId", "original-table");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ObjectException error = Assertions.assertThrows(ObjectException.class, () -> env.writer.assertSafeChanges(env.application(), List.of(new Change(table, Decision.REMOVE, "0".repeat(64))), Map.of(), env.user, false));
            Assertions.assertEquals("TABLE_EXCLUSIVE_SCOPE_UNPROVEN", blockedCode(error), String.valueOf(error.getObjectData()));
            Assertions.assertEquals(1, env.count("F_TABLE_STRUCT", "TABLE_ID='original-table'"));
            Assertions.assertEquals(2, env.count("F_APPLICATION_RESOURCES", "RESOURCE_ID='database'")); env.assertSentinels();
        }
    }

    @Test
    void prospectiveResourceBindingDoesNotProveAnExistingUnauthorizedOriginalTable() {
        Environment env = new Environment(); env.addTable(false);
        env.jdbc.update("delete from F_APPLICATION_RESOURCES where APPLICATION_ID='B'");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            List<SnapshotDefinition> protection = env.currentDefinitions();
            List<SnapshotDefinition> desired = new ArrayList<>(protection);
            ApplicationResources binding = new ApplicationResources(); binding.setApplicationId("B"); binding.setTopUnit("tenant"); binding.setResourceId("database"); binding.setResourceType("1"); binding.setAssociationType("W");
            desired.add(snapshot("resource-binding", JSONObject.of("applicationId", "B", "resourceId", "database"), "CURRENT", ProjectImportNativeKeys.entity(binding)));
            desired.add(snapshot("service", JSONObject.of("serviceId", "database"), "CURRENT", env.serviceBody()));
            desired.add(snapshot("table", JSONObject.of("tableId", "original-table"), "DRAFT", ProjectImportNativeKeys.entity(env.tables.getObjectById("original-table"))));
            ObjectException error = Assertions.assertThrows(ObjectException.class, () -> env.restore.prepare("B", env.capture(1, desired), env.capture(7, protection), env.user));
            Assertions.assertEquals("ORIGINAL_KEY_OCCUPIED", blockedCode(error), String.valueOf(error.getObjectData()));
            Assertions.assertEquals(0, env.count("F_APPLICATION_RESOURCES", "APPLICATION_ID='B'")); env.assertCounters(7, 2); env.assertSentinels();
        }
    }

    @Test
    void removingTableAndResourceBindingProvesTheOldAuthorizedTargetBeforeDeletingTheBinding() {
        Environment env = new Environment(); env.addTable(false);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            List<SnapshotDefinition> base = env.currentDefinitions(); List<SnapshotDefinition> protection = new ArrayList<>(base);
            protection.add(snapshot("resource-binding", JSONObject.of("applicationId", "B", "resourceId", "database"), "CURRENT", ProjectImportNativeKeys.entity(env.resources.getObjectById(JSONObject.of("applicationId", "B", "resourceId", "database")))));
            protection.add(snapshot("service", JSONObject.of("serviceId", "database"), "CURRENT", env.serviceBody()));
            protection.add(snapshot("table", JSONObject.of("tableId", "original-table"), "DRAFT", ProjectImportNativeKeys.entity(env.tables.getObjectById("original-table"))));
            FrozenPlan plan = env.register(env.restore.prepare("B", env.capture(1, base), env.capture(7, protection), env.user));
            env.apply(plan);
            Assertions.assertEquals(0, env.count("F_TABLE_STRUCT", "TABLE_ID='original-table'"));
            Assertions.assertEquals(0, env.count("F_APPLICATION_RESOURCES", "RESOURCE_ID='database'"));
            Assertions.assertEquals(1, env.count("F_DATA_SERVICE", "SERVICE_ID='database'"));
            env.assertCounters(8, 3); Assertions.assertEquals("DB_APPLIED", env.phase()); env.assertSentinels();
        }
    }

    @Test
    void lockedApplyRechecksFrozenCanonicalGitConfigRevisionBeforeAnyRestoreDomainWrite() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            FrozenPlan plan = env.prepareReplacement();
            env.jdbc.update("update F_APPLICATION_INFO set GIT_CONFIG_REVISION=2 where APPLICATION_ID='B'");
            Assertions.assertThrows(ObjectException.class, () -> env.apply(plan));
            env.jdbc.update("update F_APPLICATION_INFO set GIT_CONFIG_REVISION=1 where APPLICATION_ID='B'");
            for (Object configRevision : new Object[]{null, 1L, "01", "2"}) {
                if (configRevision == null) env.operationFacts.remove("configRevision"); else env.operationFacts.put("configRevision", configRevision);
                Assertions.assertThrows(ObjectException.class, () -> env.apply(plan));
                Assertions.assertEquals("Current module", env.moduleName("original-update"));
                Assertions.assertEquals(0, env.count("F_MODULE_INFO", "MODULE_ID='original-create'"));
                Assertions.assertEquals("ARTIFACT_READY", env.phase()); Assertions.assertNull(env.operation().getCheckpointJson()); env.assertCounters(7, 2);
            }
            env.operationFacts.put("configRevision", "1"); env.apply(plan); env.assertCounters(8, 3);
        }
    }

    @Test
    void appliedCheckpointKeepsTheExactNativeTreeAfterLaterProjectWritesWithoutRecapturing() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            FrozenPlan plan = env.prepareReplacement(); env.apply(plan);
            ApplicationVersionOperation applied = env.operation();
            Map<String, byte[]> original = ProjectArchiveIO.treeFiles(ProjectRestoreAppliedArchiveSupport.read(applied));
            env.transaction.executeWithoutResult(status -> env.gate.execute("B", "3", env.user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                env.jdbc.update("update F_MODULE_INFO set MODULE_NAME='Later project edit' where MODULE_ID='original-update'");
                env.gate.markChanged("B"); return null;
            }));
            ProjectArchivePackage retry = ProjectRestoreAppliedArchiveSupport.read(env.operation());
            assertCapturedModule(retry, "Historical module", "8"); env.assertCounters(9, 3);
            Map<String, byte[]> recovered = ProjectArchiveIO.treeFiles(retry);
            Assertions.assertEquals(original.keySet(), recovered.keySet());
            original.forEach((path, bytes) -> Assertions.assertArrayEquals(bytes, recovered.get(path)));
            JSONObject nativeApplication = JSON.parseObject(recovered.get(".locode/application.json"));
            Assertions.assertTrue(nativeApplication.containsKey("applicationDesc")); Assertions.assertNull(nativeApplication.get("applicationDesc"));
        }
    }

    @Test
    void failedFinalNativeCaptureRollsBackAllRestoreWritesBeforeDbAppliedCanBeRecorded() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            FrozenPlan plan = env.prepareReplacement();
            ProjectSnapshotManager broken = Mockito.mock(ProjectSnapshotManager.class);
            Mockito.when(broken.captureInVersionTransaction("B", env.user)).thenThrow(new IllegalStateException("Explicit final native capture failure"));
            wire(env.restore, "snapshots", broken);
            Assertions.assertThrows(IllegalStateException.class, () -> env.apply(plan));
            Assertions.assertEquals("Current module", env.moduleName("original-update"));
            Assertions.assertEquals(1, env.count("F_MODULE_INFO", "MODULE_ID='original-remove'"));
            Assertions.assertEquals(0, env.count("F_MODULE_INFO", "MODULE_ID='original-create'"));
            Assertions.assertEquals("ARTIFACT_READY", env.phase()); Assertions.assertNull(env.operation().getCheckpointJson());
            Mockito.verify(env.journal, Mockito.never()).recordDbApplied(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
            env.assertCounters(7, 2); env.assertSentinels();
        }
    }

    @Test
    void versionTransactionCaptureReadsUncommittedNativeBodyAndTheProjectedRevisionBeforeRollback() {
        Environment env = new Environment(); ProjectSnapshotManager snapshots = env.snapshotCollector();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage result = env.transaction.execute(status -> env.gate.execute("B", "2", env.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                env.jdbc.update("update F_MODULE_INFO set MODULE_NAME='Uncommitted restored body' where MODULE_ID='original-update'");
                env.gate.markChanged("B");
                Assertions.assertEquals(7L, env.application().getProjectRevision());
                ProjectArchivePackage archive = snapshots.captureInVersionTransaction("B", env.user);
                assertCapturedModule(archive, "Uncommitted restored body", "8");
                Assertions.assertEquals(7L, env.application().getProjectRevision());
                status.setRollbackOnly(); return archive;
            }));
            assertCapturedModule(result, "Uncommitted restored body", "8");
            Assertions.assertEquals("Current module", env.moduleName("original-update")); env.assertCounters(7, 2); env.assertSentinels();
        }
    }

    @Test
    void committedVersionTransactionCaptureMatchesOnePersistedRevisionAndGeneration() {
        Environment env = new Environment(); ProjectSnapshotManager snapshots = env.snapshotCollector();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage result = env.transaction.execute(status -> env.gate.execute("B", "2", env.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                env.jdbc.update("update F_MODULE_INFO set MODULE_NAME='Committed restored body' where MODULE_ID='original-update'");
                env.gate.markChanged("B"); return snapshots.captureInVersionTransaction("B", env.user);
            }));
            assertCapturedModule(result, "Committed restored body", "8");
            Assertions.assertEquals("Committed restored body", env.moduleName("original-update")); env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void internalCaptureRequiresTheExistingVersionTransactionAndRejectsContentOrUnscopedTransactions() {
        Environment env = new Environment(); ProjectSnapshotManager snapshots = env.snapshotCollector();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(IllegalTransactionStateException.class, () -> snapshots.captureInVersionTransaction("B", env.user));
            ObjectException unscoped = Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> snapshots.captureInVersionTransaction("B", env.user)));
            Assertions.assertEquals("PROJECT_WRITE_SCOPE_CONFLICT", ((JSONObject) unscoped.getObjectData()).getString("code"));
            ObjectException content = Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.gate.execute("B", "2", env.user, ProjectWriteGateManager.WriteMode.CONTENT, () -> snapshots.captureInVersionTransaction("B", env.user))));
            Assertions.assertEquals("PROJECT_WRITE_SCOPE_CONFLICT", ((JSONObject) content.getObjectData()).getString("code"));
            env.assertCounters(7, 2); Assertions.assertEquals("Current module", env.moduleName("original-update")); env.assertSentinels();
        }
    }

    private static void assertCapturedModule(ProjectArchivePackage archive, String moduleName, String revision) {
        ProjectArchiveIO.validate(archive);
        Assertions.assertEquals("FULL", archive.manifest().getString("packageScope"));
        Assertions.assertEquals("DRAFT", archive.manifest().getString("snapshotType"));
        Assertions.assertEquals(revision, archive.manifest().getString("captureRevision"));
        var module = ProjectArchiveIO.decodeDefinitions(archive).stream().filter(row -> "module".equals(row.objectKey().getString("kind")) && "original-update".equals(row.sourceKey().getString("moduleId"))).findFirst().orElseThrow();
        Assertions.assertEquals(moduleName, module.body().getString("moduleName"));
    }

    private static Decision decision(FrozenPlan plan, TypedKey key) { return plan.changes().stream().filter(value -> value.objectKey().equals(key)).findFirst().orElseThrow().decision(); }
    private static TypedKey key(String kind, String field, String value) { return TypedKey.of(kind, JSONObject.of(field, value)); }
    private static SnapshotDefinition snapshot(String kind, JSONObject key, String state, JSONObject body) { return new SnapshotDefinition(kind, key, state, "DRAFT".equals(state) ? "0" : null, null, Set.of("service", "catalog", "rule", "formula").contains(kind) ? "TENANT" : "PROJECT", body); }
    private static String blockedCode(ObjectException error) {
        JSONObject details = Assertions.assertInstanceOf(JSONObject.class, error.getObjectData(), error.getMessage());
        Assertions.assertFalse(details.getBooleanValue("canExecute"));
        return details.getJSONArray("diagnostics").getJSONObject(0).getString("code");
    }

    private static class Environment {
        final DriverManagerDataSource data = new DriverManagerDataSource("jdbc:h2:mem:restore_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        final JdbcTemplate jdbc = new JdbcTemplate(data);
        final TransactionTemplate transaction = new TransactionTemplate(new DataSourceTransactionManager(data));
        final ApplicationInfoDao applications = dao(new ApplicationInfoDao(), ApplicationInfo.class);
        final ModuleInfoDao modules = dao(new ModuleInfoDao(), ModuleInfo.class);
        final ApplicationDocumentDao documents = dao(new ApplicationDocumentDao(), ApplicationDocument.class);
        final ApplicationResourcesDao resources = dao(new ApplicationResourcesDao(), ApplicationResources.class);
        final RoleInfoDao roles = dao(new RoleInfoDao(), RoleInfo.class);
        final UserRoleDao userRoles = dao(new UserRoleDao(), UserRole.class);
        final RolePowerDao powers = dao(new RolePowerDao(), RolePower.class);
        final PageDraftDao pageDrafts = dao(new PageDraftDao(), PageDraft.class);
        final PageDefineDao pages = dao(new PageDefineDao(), PageDefine.class);
        final OptApiDraftDao apiDrafts = dao(new OptApiDraftDao(), OptApiDraft.class);
        final OptApiInfoDao apis = dao(new OptApiInfoDao(), OptApiInfo.class);
        final FlowInfoDao flows = dao(new FlowInfoDao(), FlowInfo.class);
        final NodeInfoDao nodes = dao(new NodeInfoDao(), NodeInfo.class);
        final FlowTransitionDao transitions = dao(new FlowTransitionDao(), FlowTransition.class);
        final OntologyDefineDao ontologies = dao(new OntologyDefineDao(), OntologyDefine.class);
        final DataServiceDao services = dao(new DataServiceDao(), DataService.class);
        final TableStructDao tables = dao(new TableStructDao(), TableStruct.class);
        final MetaTableDao formalTables = dao(new MetaTableDao(), MetaTable.class);
        final MetaColumnDao columns = dao(new MetaColumnDao(), MetaColumn.class);
        final MetaRelationDao relations = dao(new MetaRelationDao(), MetaRelation.class);
        final ProjectWriteGateManagerImpl gate = new ProjectWriteGateManagerImpl();
        final ProjectRestoreDraftWriter writer = new ProjectRestoreDraftWriter();
        final ProjectImportNativeTargetLoader targets = new ProjectImportNativeTargetLoader();
        final ProjectImportBindingVerifierImpl verifier = new ProjectImportBindingVerifierImpl();
        final ApplicationVersionOperationManager journal = Mockito.mock(ApplicationVersionOperationManager.class);
        final ProjectRestoreApplyManagerImpl restore = new ProjectRestoreApplyManagerImpl();
        final ProjectStaticAssets staticAssets = Mockito.mock(ProjectStaticAssets.class);
        final ApplicationResourcesManager permissions = Mockito.mock(ApplicationResourcesManager.class);
        final UserInfo user = new UserInfo();
        JSONObject operationFacts;
        boolean failAfterJournal;

        Environment() {
            user.setUserCode("developer");
            jdbc.execute("create table TEST_OPERATION(OPERATION_ID varchar(22) primary key, PHASE varchar(32), CHECKPOINT_JSON clob, RESULT_JSON clob)");
            jdbc.execute("create table TEST_RUNTIME_AND_BUSINESS(K varchar(32) primary key,V varchar(2000))");
            jdbc.update("insert into TEST_RUNTIME_AND_BUSINESS values('runtime-business-sentinel','preserved')");
            jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION,GIT_CONFIG_REVISION,APP_NAME,APP_SET_UP,GIT_CONFIG) values('B','tenant','T',?,7,2,1,'Project',?,?)", IDENTITY,
                    "{\"loginPage\":{\"source\":\"builtin\",\"id\":\"login-default\"},\"im\":{\"groupId\":\"runtime-group\"}}", "{\"tokenCiphertext\":\"private-current\"}");
            jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('original-update','B','Current module','O'),('original-remove','B','Remove this draft','O')");
            jdbc.update("insert into F_PAGE_DEFINE(PAGE_ID,MODULE_ID,APPLICATION_ID,TOP_UNIT,PAGE_DEFINITION,IS_DELETED) values('formal-sentinel','original-update','B','tenant','{\"formal\":true}',false)");
            ApplicationDocument workspace = new ApplicationDocument(); workspace.setDocId(ApplicationDocument.buildSingletonDocId("B", "workspace")); workspace.setApplicationId("B"); workspace.setDocType("workspace"); workspace.setDeleted(false); workspace.setDocContent(workspaceContent("current-directory", 40, false)); documents.saveNewObject(workspace);
            wire(gate, "applicationInfoDao", applications);
            for (Object owner : List.of(writer, targets)) {
                wire(owner, "applications", applications); wire(owner, "modules", modules); wire(owner, "documents", documents); wire(owner, "roles", roles); wire(owner, "powers", powers); wire(owner, "resources", resources); wire(owner, "flows", flows); wire(owner, "ontologies", ontologies);
            }

            wire(writer, "pages", pageDrafts); wire(writer, "publishedPages", pages); wire(writer, "apis", apiDrafts); wire(writer, "publishedApis", apis); wire(writer, "userRoles", userRoles); wire(writer, "tables", tables); wire(writer, "resourcePermissions", permissions); wire(writer, "gate", gate);
            wire(writer, "nodes", nodes); wire(writer, "transitions", transitions);
            wire(targets, "pageDrafts", pageDrafts); wire(targets, "pages", pages); wire(targets, "apiDrafts", apiDrafts); wire(targets, "apis", apis); wire(targets, "tableDrafts", tables); wire(targets, "tables", formalTables); wire(targets, "columns", columns); wire(targets, "relations", relations);
            wire(targets, "nodes", nodes); wire(targets, "transitions", transitions);
            wire(verifier, "applications", applications); wire(verifier, "writeGate", gate); wire(verifier, "resources", resources); wire(verifier, "services", services); wire(verifier, "nativeTargets", targets);
            wire(restore, "applications", applications); wire(restore, "gate", gate); wire(restore, "targets", targets); wire(restore, "writer", writer); wire(restore, "verifier", verifier); wire(restore, "operations", journal);
            wire(restore, "snapshots", snapshotCollector());
        }

        FrozenPlan prepareReplacement() {
            List<SnapshotDefinition> current = currentDefinitions(); List<SnapshotDefinition> desired = new ArrayList<>();
            for (SnapshotDefinition row : current) {
                if (row.kind().equals("module") && row.sourceKey().getString("moduleId").equals("original-remove")) continue;
                JSONObject body = JSON.parseObject(JSON.toJSONString(row.body(), com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
                if (row.kind().equals("module")) body.put("moduleName", "Historical module");
                if (row.kind().equals("document") && "workspace".equals(body.getString("docType"))) body.put("docContent", workspaceContent("restore-directory", 999, true));
                desired.add(new SnapshotDefinition(row.kind(), row.sourceKey(), row.state(), row.version(), row.docType(), row.scope(), body));
            }
            ModuleInfo created = new ModuleInfo(); created.setModuleId("original-create"); created.setApplicationId("B"); created.setModuleType("O"); created.setModuleName("Restored module");
            desired.add(snapshot("module", CREATED.key(), "CURRENT", ProjectImportNativeKeys.entity(created)));
            return register(restore.prepare("B", capture(1, desired), capture(7, current), user));
        }

        List<SnapshotDefinition> currentDefinitions() {
            List<SnapshotDefinition> result = new ArrayList<>();
            result.add(snapshot("application", JSONObject.of("applicationId", "B"), "CURRENT", ProjectRestoreDraftWriter.applicationBody(application())));
            TypedKey workspace = key("document", "docId", ApplicationDocument.buildSingletonDocId("B", "workspace"));
            for (TypedKey object : List.of(UPDATED, REMOVED, key("module", "moduleId", ModuleInfo.commonModuleId("B")), workspace, key("page", "pageId", "formal-sentinel"))) {
                var proof = targets.loadNativeTargets(application(), List.of(object)).get(object);
                for (ProjectImportDefinition row : proof.definitions()) {
                    // A FULL snapshot carries every native column, including null; portable
                    // target-proof JSON currently omits those null columns.
                    Object nativeRow = switch (row.sourceKey().kind()) {
                        case "module" -> modules.getObjectById(row.sourceKey().key().getString("moduleId"));
                        case "document" -> documents.getObjectById(row.sourceKey().key().getString("docId"));
                        case "page" -> pages.getObjectById(row.sourceKey().key().getString("pageId"));
                        default -> throw new AssertionError("Unsupported baseline native domain");
                    };
                    result.add(new SnapshotDefinition(row.sourceKey().kind(), row.sourceKey().key(), row.state(), row.version(),
                            row.docType(), row.scope(), ProjectImportNativeKeys.entity(nativeRow)));
                }
            }
            return result;
        }

        ProjectArchivePackage capture(long revision, List<SnapshotDefinition> definitions) {
            ApplicationInfo source = application(); source.setProjectRevision(revision);
            JSONObject body = definitions.stream().filter(row -> row.kind().equals("document") && "workspace".equals(row.body().getString("docType"))).findFirst().orElseThrow().body();
            JSONObject tree = JSON.parseObject(body.getString("docContent")).getJSONObject("fileTree");
            return new ProjectSnapshotManagerImpl().assemble(new LoadedProject(source, tree, definitions, new JSONArray()), new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "snapshot-author");
        }

        FrozenPlan register(FrozenPlan prepared) {
            FrozenPlan plan = prepared.withOperationId(OPERATION); operationFacts = JSONObject.of("restorePlan", plan.toFacts(), "configRevision", "1");
            jdbc.update("insert into TEST_OPERATION (OPERATION_ID, PHASE) values(?, 'ARTIFACT_READY')", OPERATION);
            Mockito.when(journal.getInternal("B", OPERATION, user)).thenAnswer(call -> {
                ApplicationVersionOperation operation = new ApplicationVersionOperation(); operation.setOperationId(OPERATION); operation.setApplicationId("B"); operation.setTopUnit("tenant"); operation.setProjectIdentity(IDENTITY); operation.setExpectedRevision(plan.expectedProjectRevision()); operation.setExpectedGeneration(plan.expectedGeneration()); operation.setContentDigest(plan.sourceArchive().manifest().getString("contentDigest")); operation.setOperationType("RESTORE"); operation.setOperationState("RUNNING"); operation.setOperationPhase(phase()); operation.setFrozenInputJson(operationFacts);
                operation.setCheckpointJson(JSON.parseObject(jdbc.queryForObject("select CHECKPOINT_JSON from TEST_OPERATION where OPERATION_ID=?", String.class, OPERATION)));
                operation.setResultJson(JSON.parseObject(jdbc.queryForObject("select RESULT_JSON from TEST_OPERATION where OPERATION_ID=?", String.class, OPERATION))); return operation;
            });
            Mockito.when(journal.recordDbApplied(Mockito.eq("B"), Mockito.eq(OPERATION), Mockito.eq(ApplicationVersionOperation.Phase.ARTIFACT_READY), Mockito.any(), Mockito.any(), Mockito.eq(user))).thenAnswer(call -> {
                JSONObject checkpoint = new JSONObject((JSONObject) call.getArgument(3)), result = call.getArgument(4);
                checkpoint.put("dbApplied", true); checkpoint.put("appliedRevision", result.getString("appliedRevision")); checkpoint.put("generation", result.getString("appliedGeneration"));
                jdbc.update("update TEST_OPERATION set PHASE='DB_APPLIED',CHECKPOINT_JSON=?,RESULT_JSON=? where OPERATION_ID=?", JSON.toJSONString(checkpoint, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue), JSON.toJSONString(result, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue), OPERATION);
                if (failAfterJournal) throw new IllegalStateException("Explicit failure after all restore and journal mutations");
                return journal.getInternal("B", OPERATION, user);
            }); return plan;
        }

        JSONObject apply(FrozenPlan plan) { return transaction.execute(status -> restore.apply("B", plan, user)); }
        ApplicationVersionOperation operation() { return journal.getInternal("B", OPERATION, user); }
        ApplicationInfo application() { return applications.getObjectById("B"); }
        JSONObject workspace() { return JSON.parseObject(documents.getObjectById(ApplicationDocument.buildSingletonDocId("B", "workspace")).getDocContent()); }
        String moduleName(String id) { return jdbc.queryForObject("select MODULE_NAME from F_MODULE_INFO where MODULE_ID=?", String.class, id); }
        String phase() { return jdbc.queryForObject("select PHASE from TEST_OPERATION where OPERATION_ID=?", String.class, OPERATION); }
        int count(String table, String predicate) { return jdbc.queryForObject("select count(*) from " + table + " where " + predicate, Integer.class); }
        void assertCounters(long revision, long generation) { Assertions.assertEquals(revision, application().getProjectRevision()); Assertions.assertEquals(generation, application().getGeneration()); }
        void assertSentinels() {
            Assertions.assertEquals("{\"formal\":true}", jdbc.queryForObject("select PAGE_DEFINITION from F_PAGE_DEFINE where PAGE_ID='formal-sentinel'", String.class));
            Assertions.assertEquals("private-current", application().getGitConfig().getString("tokenCiphertext"));
            Assertions.assertEquals("runtime-group", application().getAppSetUp().getJSONObject("im").getString("groupId"));
            Assertions.assertEquals("preserved", jdbc.queryForObject("select V from TEST_RUNTIME_AND_BUSINESS", String.class));
        }
        JSONObject serviceBody() { return JSONObject.of("serviceId", "database", "topUnit", "tenant", "serviceName", "Database", "serviceType", "D", "serviceDesc", null); }
        void addApiDraft() {
            OptApiDraft api = new OptApiDraft(); api.setOptApiId("original-api"); api.setApplicationId("B"); api.setTopUnit("tenant"); api.setModuleId("original-update");
            api.setOptName("Original API"); api.setOptDesc("Original design"); api.setRouteUrl("original-api"); api.setTaskType("P"); api.setRequestBodyType("obj"); api.setAsyncRun(false);
            api.setDataOptDescJson(JSONObject.of("nodes", new JSONArray(), "links", new JSONArray()));
            api.setPublishTime(new Date(1_700_000_000_000L)); api.setLastRunTime(new Date(1_700_000_001_000L)); api.setNextRunTime(new Date(1_700_000_002_000L)); apiDrafts.saveNewObject(api);
            ApplicationDocument document = documents.getObjectById(ApplicationDocument.buildSingletonDocId("B", "workspace")); JSONObject content = JSON.parseObject(document.getDocContent());
            content.getJSONObject("fileTree").getJSONArray("nodes").add(JSONObject.of("id", "api-file", "parentId", "current-directory", "type", "file", "docType", "api", "name", "Original API", "remoteId", "original-api"));
            document.setDocContent(content.toJSONString()); documents.mergeObject(document);
        }
        JSONObject originalPageDefinition() { return JSONObject.of("sourceText", "source正文".repeat(500)); }
        void addPageDraft() {
            PageDraft page = new PageDraft(); page.setPageId("original-page"); page.setPageName("Original page");
            page.setApplicationId("B"); page.setTopUnit("tenant"); page.setModuleId("original-update");
            page.setPageDefinition(originalPageDefinition()); pageDrafts.saveNewObject(page);
            ApplicationDocument document = documents.getObjectById(ApplicationDocument.buildSingletonDocId("B", "workspace"));
            JSONObject content = JSON.parseObject(document.getDocContent());
            content.getJSONObject("fileTree").getJSONArray("nodes").add(JSONObject.of("id", "page-file", "parentId", "current-directory",
                    "type", "file", "docType", "page", "name", "Original page", "remoteId", "original-page"));
            document.setDocContent(content.toJSONString()); documents.mergeObject(document);
        }
        void addTable(boolean shared) {
            jdbc.update("insert into F_DATA_SERVICE(SERVICE_ID,TOP_UNIT,SERVICE_NAME,SERVICE_TYPE) values('database','tenant','Database','D')");
            jdbc.update("insert into F_APPLICATION_RESOURCES(APPLICATION_ID,RESOURCE_ID,TOP_UNIT,RESOURCE_TYPE,ASSOCIATION_TYPE,AS_DEFAULT) values('B','database','tenant','1','W','F')");
            if (shared) jdbc.update("insert into F_APPLICATION_RESOURCES(APPLICATION_ID,RESOURCE_ID,TOP_UNIT,RESOURCE_TYPE,ASSOCIATION_TYPE,AS_DEFAULT) values('C','database','tenant','1','W','F')");
            TableStruct table = new TableStruct(); table.setTableId("original-table"); table.setServiceId("database"); table.setTableName("ORIGINAL_TABLE"); table.setTableType("T"); table.setPublishStatus("N"); tables.saveNewObject(table);
        }
        ProjectSnapshotManager snapshotCollector() {
            if (modules.getObjectById(ModuleInfo.commonModuleId("B")) == null) {
                ModuleInfo common = new ModuleInfo(); common.setModuleId(ModuleInfo.commonModuleId("B")); common.setApplicationId("B"); common.setModuleType("C"); common.setModuleName("Common"); modules.saveNewObject(common);
            }
            ProjectSnapshotDatabaseLoader loader = new ProjectSnapshotDatabaseLoader();
            // Every snapshot domain uses its real DAO on this same platform datasource. Empty
            // domains have actual empty H2 tables, rather than mocked successful enumeration.
            for (Field field : ProjectSnapshotDatabaseLoader.class.getDeclaredFields()) if (BaseDaoImpl.class.isAssignableFrom(field.getType())) {
                try {
                    BaseDaoImpl<?, ?> domain = (BaseDaoImpl<?, ?>) field.getType().getDeclaredConstructor().newInstance();
                    Class<?> type = domain.getPoClass(); String table = type.getAnnotation(jakarta.persistence.Table.class).name().toUpperCase(Locale.ROOT);
                    if (jdbc.queryForObject("select count(*) from INFORMATION_SCHEMA.TABLES where TABLE_SCHEMA='PUBLIC' and TABLE_NAME=?", Integer.class, table) == 0) schema(jdbc, type);
                    domain.setDataSource(data); wire(loader, field.getName(), domain);
                } catch (ReflectiveOperationException error) { throw new AssertionError("Cannot construct real snapshot domain DAO", error); }
            }
            ProjectSnapshotManagerImpl target = new ProjectSnapshotManagerImpl(); wire(target, "applicationInfoDao", applications); wire(target, "loader", loader); wire(target, "writeGate", gate);
            wire(target, "staticAssets", staticAssets);
            ProxyFactory proxy = new ProxyFactory(target);
            proxy.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(data), new AnnotationTransactionAttributeSource()));
            return (ProjectSnapshotManager) proxy.getProxy();
        }
        <T extends BaseDaoImpl<?, ?>> T dao(T dao, Class<?> type) { schema(jdbc, type); dao.setDataSource(data); return dao; }
    }

    private static void wire(Object target, String field, Object value) { ReflectionTestUtils.setField(target, field, value); }
    private static String workspaceContent(String directory, long revision, boolean untrustedControls) {
        JSONObject node = JSONObject.of("id", directory, "type", "directory", "name", "Directory", "createdAt", 123L, "updatedAt", 123L, "nodeRevision", "999", "createdBy", "old-author");
        JSONObject body = JSONObject.of("workspaceSync", JSONObject.of("mode", "v2", "revision", Long.toString(revision), "changes", JSONArray.of(JSONObject.of("stale", true)), "recentOperations", JSONArray.of("old-operation")), "fileTree", JSONObject.of("nodes", JSONArray.of(node), "tombstones", new JSONArray()));
        if (untrustedControls) {
            for (String field : List.of("outbox", "receipt", "archiveSources", "dirty", "syncStatus")) node.put(field, JSONObject.of("untrusted", true));
            for (String field : List.of("outbox", "receipt", "archiveSources")) body.put(field, JSONObject.of("untrusted", true));
        }
        return body.toJSONString();
    }
    private static void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>(), keys = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            Class<?> javaType = field.getType();
            String sqlType = javaType == JSONObject.class || javaType == JSONArray.class || Set.of("DOC_CONTENT", "PAGE_DEFINITION", "APP_PAGE_DEFINITION").contains(column.name().toUpperCase(Locale.ROOT)) ? "clob"
                    : Date.class.isAssignableFrom(javaType) ? "timestamp" : javaType == Long.class || javaType == long.class ? "bigint" : javaType == Integer.class || javaType == int.class ? "integer"
                    : javaType == Boolean.class || javaType == boolean.class ? "boolean" : "varchar(2000)";
            columns.add(column.name() + " " + sqlType); if (field.isAnnotationPresent(Id.class)) keys.add(column.name());
        }
        if (!keys.isEmpty()) columns.add("primary key(" + String.join(",", keys) + ")");
        jdbc.execute("create table " + type.getAnnotation(jakarta.persistence.Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
