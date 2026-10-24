package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.dde.dto.ApiPublicationStatus;
import net.locode.platform.dde.engine.RouteMetadata;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.ApiPublicationDigest;
import net.locode.platform.dde.service.impl.OptApiInfoCache;
import net.locode.platform.dde.service.impl.OptApiInfoManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.Date;
import java.util.List;

class ApiPublicationTest {
    private OptApiDraftDao drafts;
    private OptApiInfoDao definitions;
    private ApplicationDocumentManager documents;
    private RouteMetadata routes;
    private OptApiInfoCache apiCache;
    private OptApiInfoManagerImpl manager;
    private OptApiDraft draft;

    @BeforeEach
    void setup() {
        drafts = Mockito.mock(OptApiDraftDao.class);
        definitions = Mockito.mock(OptApiInfoDao.class);
        documents = Mockito.mock(ApplicationDocumentManager.class);
        routes = Mockito.mock(RouteMetadata.class);
        apiCache = Mockito.mock(OptApiInfoCache.class);
        manager = new OptApiInfoManagerImpl();
        ReflectionTestUtils.setField(manager, "optApiDraftDao", drafts);
        ReflectionTestUtils.setField(manager, "optApiInfoDao", definitions);
        ReflectionTestUtils.setField(manager, "applicationDocumentManager", documents);
        ReflectionTestUtils.setField(manager, "routeMetadata", routes);
        ReflectionTestUtils.setField(manager, "optApiInfoCache", apiCache);
        draft = new OptApiDraft();
        draft.setOptApiId("api"); draft.setOptName("出库查询");
        draft.setApplicationId("app"); draft.setTopUnit("tenant");
        draft.setDataOptDescJson(JSON.parseObject("{\"type\":\"define-data\",\"value\":1}"));
        Mockito.when(drafts.getObjectById("api")).thenReturn(draft);
        Mockito.when(drafts.listApiWithDefByApplicationId("app")).thenReturn(List.of(draft));
        Mockito.when(definitions.listApiWithDefByApplicationId("app")).thenReturn(List.of());
    }

    @Test
    void publicationUsesTheExactReviewedStoredDraftWithoutMigratingHistoricalMirrors() {
        draft.setOptDesc("x".repeat(256));
        draft.setSchemaProps(JSONObject.of("gatewayEditorDocument", JSONObject.of("meta",
                JSONObject.of("optDesc", "historical mirror".repeat(30)))));
        String originalSchema = draft.getSchemaProps().toJSONString();
        String reviewed = ApiPublicationDigest.digest(draft);
        OptApiInfo published = manager.publishOptApiDraft("api", "author", reviewed);
        Assertions.assertEquals("x".repeat(256), published.getOptDesc());
        Assertions.assertEquals(originalSchema, draft.getSchemaProps().toJSONString());
        Assertions.assertEquals(reviewed, ApiPublicationDigest.digest(draft));
        Assertions.assertEquals(reviewed, ApiPublicationDigest.digest(published));
        Mockito.verify(drafts).updateObject(Mockito.eq(new String[]{"publishTime"}), Mockito.same(draft));
        Mockito.verify(definitions).saveNewObject(published);
        Mockito.verify(routes).rebuildMetadataTree("app");
        Mockito.verify(apiCache).evict("api");
    }

    @Test
    void publicationDoesNotManufactureAnAbsentMirrorAfterTheFreshPreview() {
        draft.setOptDesc("stored summary");
        draft.setSchemaProps(JSONObject.of("gatewayEditorDocument", JSONObject.of("meta", new JSONObject())));
        String reviewed = ApiPublicationDigest.digest(draft);
        OptApiInfo published = manager.publishOptApiDraft("api", "author", reviewed);
        Assertions.assertFalse(draft.getSchemaProps().getJSONObject("gatewayEditorDocument").getJSONObject("meta").containsKey("optDesc"));
        Assertions.assertEquals(reviewed, ApiPublicationDigest.digest(published));
    }

    @Test
    void digestPreservesExecutionSemanticsAndIgnoresSystemFields() {
        String digest = ApiPublicationDigest.digest(draft);
        draft.setDataOptDescJson(JSON.parseObject("{\"value\":1.0,\"type\":\"define-data\"}"));
        draft.setPublishTime(new Date()); draft.setLastUpdator("someone"); draft.setLastRunTime(new Date());
        Assertions.assertEquals(digest, ApiPublicationDigest.digest(draft));
        draft.setDataOptDescJson(JSON.parseObject("{\"steps\":[1,2]}"));
        digest = ApiPublicationDigest.digest(draft);
        draft.setDataOptDescJson(JSON.parseObject("{\"steps\":[2,1]}"));
        Assertions.assertNotEquals(digest, ApiPublicationDigest.digest(draft));
        digest = ApiPublicationDigest.digest(draft);
        draft.setExtProps(JSON.parseObject("{\"transactionErrorPolicy\":\"rollback\"}"));
        Assertions.assertNotEquals(digest, ApiPublicationDigest.digest(draft));
    }

    @Test
    void lifecycleUsesActualDefinitionAndReturnsOnlyMetadataWithTheWorkspaceRevision() {
        draft.setPublishTime(new Date());
        Assertions.assertEquals("unpublished", manager.listPublicationStatus("app").get(0).status());
        Mockito.when(documents.getDocumentJson("app", null, ApplicationDocument.DOC_TYPE_WORKSPACE, null))
                .thenReturn(JSON.parseObject("{\"fileTree\":{\"nodes\":[{\"id\":\"local\",\"remoteId\":\"api\",\"fileType\":\"api\",\"contentRevision\":\"7\"}]}}"));
        OptApiInfo published = manager.publishOptApiDraft("api", "publisher", ApiPublicationDigest.digest(draft));
        Mockito.when(definitions.listApiWithDefByApplicationId("app")).thenReturn(List.of(published));
        ApiPublicationStatus status = manager.listPublicationStatus("app").get(0);
        Assertions.assertEquals("published", status.status());
        Assertions.assertEquals("7", status.contentRevision());
        JSONObject json = (JSONObject) JSON.toJSON(status);
        Assertions.assertFalse(json.containsKey("dataOptDescJson"));
        Assertions.assertFalse(json.containsKey("extProps"));
        draft.setRouteUrl("/changed");
        Assertions.assertEquals("modified", manager.listPublicationStatus("app").get(0).status());
        Assertions.assertNull(published.getRouteUrl());
        Mockito.verify(definitions, Mockito.times(1)).getObjectById("api");
    }

    @Test
    void repeatedPublicationPreservesTimestampAndCopiesTenantAndMockData() {
        draft.setFakeData("{\"example\":true}");
        OptApiInfo published = manager.publishOptApiDraft("api", "publisher", ApiPublicationDigest.digest(draft));
        Assertions.assertEquals("tenant", published.getTopUnit());
        Assertions.assertEquals(draft.getFakeData(), published.getFakeData());
        Date timestamp = published.getPublishTime();
        published.setTopUnit(null);
        Mockito.when(definitions.getObjectById("api")).thenReturn(published);
        draft.setLastUpdateTime(new Date());
        Assertions.assertSame(published, manager.publishOptApiDraft("api", "someone"));
        Assertions.assertEquals(timestamp, published.getPublishTime());
        Assertions.assertEquals("tenant", published.getTopUnit());
        Mockito.verify(definitions).updateObject(Mockito.eq(new String[]{"topUnit"}), Mockito.same(published));
        Mockito.verify(routes, Mockito.times(1)).rebuildMetadataTree("app");
        Mockito.verify(apiCache, Mockito.times(2)).evict("api");
    }

    @Test
    void metadataRepairRefreshesACachedFormalCopyWithoutChangingItsVersion() {
        OptApiInfo stored = new OptApiInfo();
        stored.copyFrom(draft);
        stored.setOptApiId("api");
        stored.setTopUnit(null);
        stored.setPublishTime(new Date(1000));
        Mockito.when(definitions.getObjectById("api"))
                .thenAnswer(call -> JSON.parseObject(JSON.toJSONString(stored), OptApiInfo.class));
        Mockito.when(definitions.getApiPublishTime("api")).thenReturn(stored.getPublishTime());
        Mockito.doAnswer(call -> {
            stored.setTopUnit(((OptApiInfo) call.getArgument(1)).getTopUnit());
            return null;
        }).when(definitions).updateObject(Mockito.eq(new String[]{"topUnit"}), Mockito.any(OptApiInfo.class));
        OptApiInfoCache cache = new OptApiInfoCache(definitions);
        ReflectionTestUtils.setField(manager, "optApiInfoCache", cache);
        Assertions.assertNull(cache.get("api").getTopUnit());
        manager.publishOptApiDraft("api", "publisher", ApiPublicationDigest.digest(draft));
        Assertions.assertEquals("tenant", cache.get("api").getTopUnit());
        Assertions.assertEquals(new Date(1000), cache.get("api").getPublishTime());
    }

    @Test
    void rereadsInsideTheWorkspaceLockAndRejectsConcurrentEdits() {
        String expected = ApiPublicationDigest.digest(draft);
        Mockito.doAnswer(call -> { draft.setOptDesc("concurrent change"); return null; })
                .when(documents).lockDocument("app", null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        ObjectException failure = Assertions.assertThrows(ObjectException.class,
                () -> manager.publishOptApiDraft("api", "publisher", expected));
        Assertions.assertEquals(409, failure.getExceptionCode());
        Mockito.verify(drafts, Mockito.times(2)).getObjectById("api");
        Mockito.verifyNoInteractions(definitions, routes);
    }

    @Test
    void missingAndRecycledDraftsCannotPublishButDefinitionDiagnosticsDoNotBlock() {
        Mockito.when(drafts.getObjectById("missing")).thenReturn(null);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishOptApiDraft("missing", "publisher"));
        draft.setDeleted(true);
        Assertions.assertTrue(manager.listPublicationStatus("app").isEmpty());
        Assertions.assertThrows(ObjectException.class, () -> manager.publishOptApiDraft("api", "publisher"));
        draft.setDeleted(false); draft.setDataOptDescJson(new JSONObject());
        OptApiInfo published = manager.publishOptApiDraft("api", "publisher");
        Assertions.assertTrue(published.getDataOptDescJson().isEmpty());
        Mockito.verify(definitions).saveNewObject(published);
        Mockito.when(definitions.listApiWithDefByApplicationId("app")).thenReturn(List.of(published));
        Assertions.assertEquals("published", manager.listPublicationStatus("app").get(0).status());
    }

    @Test
    void routeCacheIsInvalidatedOnlyAfterCommit() {
        TransactionSynchronizationManager.initSynchronization();
        try {
            manager.publishOptApiDraft("api", "publisher");
            Mockito.verifyNoInteractions(routes, apiCache);
            TransactionSynchronizationManager.getSynchronizations().forEach(sync -> sync.afterCommit());
            Mockito.verify(routes).rebuildMetadataTree("app");
            Mockito.verify(apiCache).evict("api");
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }
}
