package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.util.List;
import java.util.Map;

/** Captures through the production loader and real source-identity SQL, then checks committed storage. */
class ProjectSnapshotSourceIdentityH2Test {
    @Test
    void capturePersistsOnlyNullSourceIdsForDraftPublishedAndReferencedCatalogs() throws Exception {
        var env = new ProjectImportApplyManagerH2Test.Environment();
        ProjectSnapshotDatabaseLoader loader = new ProjectSnapshotDatabaseLoader();
        for (Field field : ProjectSnapshotDatabaseLoader.class.getDeclaredFields()) {
            if (BaseDaoImpl.class.isAssignableFrom(field.getType())) {
                field.setAccessible(true); field.set(loader, Mockito.mock(field.getType()));
            }
        }
        Map<String, BaseDaoImpl<?, ?>> daos = Map.of("pageDrafts", new PageDraftDao(), "pages", new PageDefineDao(),
                "apiDrafts", new OptApiDraftDao(), "apis", new OptApiInfoDao(), "flows", Mockito.spy(new FlowInfoDao()),
                "catalogs", new DataCatalogDao(), "dictionaries", new DataDictionaryDao());
        for (var entry : daos.entrySet()) {
            entry.getValue().setDataSource(env.applications.getDataSource());
            ProjectImportApplyManagerH2Test.schema(env.jdbc, entry.getValue().getPoClass());
            ReflectionTestUtils.setField(loader, entry.getKey(), entry.getValue());
        }
        for (String table : List.of("F_PAGE_DRAFT", "F_PAGE_DEFINE")) {
            env.jdbc.update("insert into " + table + " (PAGE_ID,APPLICATION_ID,TOP_UNIT,SOURCE_ID) values('page','B','tenant',null),('existing-page','B','tenant','origin-page'),('foreign','other','tenant',null)");
        }
        for (String table : List.of("F_OPT_API_DRAFT", "F_OPT_API_INFO")) {
            env.jdbc.update("insert into " + table + " (OPT_API_ID,APPLICATION_ID,TOP_UNIT,SOURCE_ID) values('api','B','tenant',null),('existing-api','B','tenant','origin-api'),('foreign','other','tenant',null)");
        }
        env.jdbc.update("insert into F_FLOW_DEFINE (FLOW_CODE,FLOW_VERSION,APPLICATION_ID,TOP_UNIT,SOURCE_ID) values('flow',0,'B','tenant',null),('flow',1,'B','tenant',null),('existing-flow',0,'B','tenant','origin-flow')");
        FlowInfoDao flows = (FlowInfoDao) daos.get("flows");
        Mockito.doAnswer(call -> {
            FlowInfo row = flows.listObjectsBySql("select * from F_FLOW_DEFINE where FLOW_CODE=? and FLOW_VERSION=?",
                    new Object[]{call.getArgument(0), call.getArgument(1)}).get(0);
            row.setNodeList(List.of()); row.setTransList(List.of()); return row;
        }).when(flows).getFlowDefineWithReferencesById(Mockito.anyString(), Mockito.anyInt());
        env.jdbc.update("insert into F_DATA_CATALOG (CATALOG_CODE,TOP_UNIT,CATALOG_STYLE,SOURCE_ID) values('bound','tenant','D',null),('referenced','tenant','D',null),('existing','tenant','D','origin-catalog'),('foreign','other','D',null)");
        ApplicationResources bound = new ApplicationResources(); bound.setApplicationId("B"); bound.setResourceId("bound"); bound.setResourceType("2");
        ApplicationResources existing = new ApplicationResources(); existing.setApplicationId("B"); existing.setResourceId("existing"); existing.setResourceType("2");
        ApplicationResources foreign = new ApplicationResources(); foreign.setApplicationId("B"); foreign.setResourceId("foreign"); foreign.setResourceType("2");
        Mockito.when(((ApplicationResourcesDao) ReflectionTestUtils.getField(loader, "bindings"))
                .listObjectsByProperties(Map.of("applicationId", "B"))).thenReturn(List.of(bound, existing, foreign));
        // A dictionary used directly by an API need not have an application-resource association.
        env.jdbc.update("update F_OPT_API_DRAFT set DATA_OPT_DESC_JSON=? where OPT_API_ID='api'",
                JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(JSONObject.of("kind", "dictionary", "config", JSONObject.of("catalog", "referenced")))).toJSONString());
        ProjectSnapshotManagerImpl manager = new ProjectSnapshotManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", env.applications); ReflectionTestUtils.setField(manager, "loader", loader);
        ReflectionTestUtils.setField(manager, "staticAssets", Mockito.mock(ProjectStaticAssets.class));
        var request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.CURRENT,
                ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            var captured = env.transaction.execute(status -> manager.capture("B", request, env.user));
            var definitions = ProjectArchiveIO.decodeDefinitions(captured);
            Assertions.assertEquals("page", definitions.stream().filter(row -> "page".equals(row.objectKey().getString("kind"))
                    && "page".equals(row.sourceKey().getString("pageId"))).findFirst().orElseThrow().body().getString("sourceId"));
            Assertions.assertEquals("bound", definitions.stream().filter(row -> "bound".equals(row.sourceKey().getString("catalogCode")))
                    .findFirst().orElseThrow().body().getString("sourceId"));
            for (String table : List.of("F_PAGE_DRAFT", "F_PAGE_DEFINE", "F_OPT_API_DRAFT", "F_OPT_API_INFO", "F_FLOW_DEFINE")) {
                Assertions.assertEquals(0, env.jdbc.queryForObject("select count(*) from " + table + " where APPLICATION_ID='B' and SOURCE_ID is null", Integer.class));
            }
            Assertions.assertEquals("origin-page", env.jdbc.queryForObject("select SOURCE_ID from F_PAGE_DRAFT where PAGE_ID='existing-page'", String.class));
            Assertions.assertEquals("origin-api", env.jdbc.queryForObject("select SOURCE_ID from F_OPT_API_INFO where OPT_API_ID='existing-api'", String.class));
            Assertions.assertEquals("origin-flow", env.jdbc.queryForObject("select SOURCE_ID from F_FLOW_DEFINE where FLOW_CODE='existing-flow'", String.class));
            Assertions.assertEquals("origin-catalog", env.jdbc.queryForObject("select SOURCE_ID from F_DATA_CATALOG where CATALOG_CODE='existing'", String.class));
            Assertions.assertEquals("referenced", env.jdbc.queryForObject("select SOURCE_ID from F_DATA_CATALOG where CATALOG_CODE='referenced'", String.class));
            Assertions.assertNull(env.jdbc.queryForObject("select SOURCE_ID from F_DATA_CATALOG where CATALOG_CODE='foreign'", String.class));
            Assertions.assertNull(env.jdbc.queryForObject("select SOURCE_ID from F_PAGE_DRAFT where PAGE_ID='foreign'", String.class));
            var second = env.transaction.execute(status -> manager.capture("B", request, env.user));
            Assertions.assertEquals(captured.manifest().getString("contentDigest"), second.manifest().getString("contentDigest"));
            env.assertCounters(7, 2);
        }
    }
}
