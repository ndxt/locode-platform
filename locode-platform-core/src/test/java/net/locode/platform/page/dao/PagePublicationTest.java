package net.locode.platform.page.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.page.dto.PagePublicationStatus;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PagePublicationDigest;
import net.locode.platform.page.service.impl.PageDefineManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.List;

class PagePublicationTest {
    private PageDraftDao drafts;
    private PageDefineDao definitions;
    private ApplicationDocumentManager documents;
    private PageDefineManagerImpl manager;
    private PageDraft draft;
    private ApplicationInfoDao applications;
    private ApplicationInfo application;

    @BeforeEach
    void setup() {
        drafts = Mockito.mock(PageDraftDao.class);
        definitions = Mockito.mock(PageDefineDao.class);
        documents = Mockito.mock(ApplicationDocumentManager.class);
        manager = new PageDefineManagerImpl();
        ReflectionTestUtils.setField(manager, "pageDraftDao", drafts);
        ReflectionTestUtils.setField(manager, "pageDefineDao", definitions);
        ReflectionTestUtils.setField(manager, "applicationDocumentManager", documents);
        applications = Mockito.mock(ApplicationInfoDao.class);
        application = new ApplicationInfo(); application.setApplicationId("app"); application.setTopUnit("tenant");
        Mockito.when(applications.getObjectExcludeLazyById("app")).thenReturn(application);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        draft = new PageDraft();
        draft.setPageId("p1"); draft.setApplicationId("app"); draft.setTopUnit("tenant");
        draft.setPageName("业务助手");
        draft.setPageDefinition(JSON.parseObject("{\"body\":{\"component\":\"Container\",\"id\":\"root\"}}"));
        draft.setDataStructure(JSON.parseObject("{\"state\":{\"a\":1,\"b\":2}}"));
        Mockito.when(drafts.getObjectById("p1")).thenReturn(draft);
        Mockito.when(drafts.listPageWithDefByApplicationId("app")).thenReturn(List.of(draft));
        Mockito.when(definitions.listPageWithDefByApplicationId("app")).thenReturn(List.of());
    }

    @Test
    void publicationRequiresAnExistingApplicationWithAnExplicitTenant() {
        Mockito.when(applications.getObjectExcludeLazyById("app")).thenReturn(null);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("p1", "publisher"));
        Mockito.when(applications.getObjectExcludeLazyById("app")).thenReturn(application);
        application.setTopUnit(null);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("p1", "publisher"));
        Mockito.verifyNoInteractions(definitions);
        Mockito.verify(drafts, Mockito.never()).updateObject(Mockito.any(String[].class), Mockito.any(PageDraft.class));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"another-tenant"})
    void publicationRepairsOnlyTenantMetadataAndKeepsDraftContentAndDigest(String oldTenant) {
        draft.setTopUnit(oldTenant);
        draft.setLastUpdateTime(new Date(123L));
        JSONObject definition = draft.getPageDefinition();
        JSONObject data = draft.getDataStructure();
        String digest = PagePublicationDigest.digest(draft);
        PageDefine published = manager.publishPageDraft("p1", "publisher", digest);
        Assertions.assertEquals("tenant", draft.getTopUnit());
        Assertions.assertEquals("tenant", published.getTopUnit());
        Assertions.assertSame(definition, draft.getPageDefinition());
        Assertions.assertSame(data, draft.getDataStructure());
        Assertions.assertEquals(digest, PagePublicationDigest.digest(draft));
        Assertions.assertEquals(digest, PagePublicationDigest.digest(published));
        Assertions.assertEquals(new Date(123L), draft.getLastUpdateTime());
        Mockito.verify(drafts).updateObject(Mockito.eq(new String[]{"topUnit"}), Mockito.same(draft));
        Mockito.verify(drafts, Mockito.never()).updateObject(Mockito.any(PageDraft.class));
    }

    @Test
    void anAlreadyPublishedPageRepairsBothTenantFieldsWithoutRepublishingContent() {
        draft.setTopUnit(null);
        PageDefine existing = new PageDefine(); existing.copyForm(draft);
        existing.setTopUnit("another-tenant"); existing.setPublishTime(new Date(123L));
        Mockito.when(definitions.getObjectById("p1")).thenReturn(existing);
        String digest = PagePublicationDigest.digest(draft);
        Assertions.assertSame(existing, manager.publishPageDraft("p1", "publisher", digest));
        Assertions.assertEquals("tenant", draft.getTopUnit());
        Assertions.assertEquals("tenant", existing.getTopUnit());
        Assertions.assertEquals(new Date(123L), existing.getPublishTime());
        Assertions.assertEquals(digest, PagePublicationDigest.digest(existing));
        Mockito.verify(drafts).updateObject(Mockito.eq(new String[]{"topUnit"}), Mockito.same(draft));
        Mockito.verify(definitions).updateObject(Mockito.eq(new String[]{"topUnit"}), Mockito.same(existing));
        Mockito.verify(definitions, Mockito.never()).updateObject(Mockito.any(PageDefine.class));
        Mockito.verify(definitions, Mockito.never()).saveNewObject(Mockito.any(PageDefine.class));
    }

    @Test
    void digestIgnoresJsonKeyOrderAndSystemFieldsButPreservesArraysAndSource() {
        String digest = PagePublicationDigest.digest(draft);
        draft.setDataStructure(JSON.parseObject("{ \"state\":{\"b\":2,\"a\":1.0} }"));
        draft.setPublishTime(new Date()); draft.setLastUpdator("someone"); draft.setLastUpdateTime(new Date());
        Assertions.assertEquals(digest, PagePublicationDigest.digest(draft));
        draft.setPageDefinition(JSON.parseObject("{\"body\":[1,2]}"));
        String array = PagePublicationDigest.digest(draft);
        draft.setPageDefinition(JSON.parseObject("{\"body\":[2,1]}"));
        Assertions.assertNotEquals(array, PagePublicationDigest.digest(draft));
        draft.setPageDefinition(JSON.parseObject("{\"config\":{\"type\":\"react-page\",\"source\":\"const a = 1;\"}}"));
        String source = PagePublicationDigest.digest(draft);
        draft.setPageDefinition(JSON.parseObject("{\"config\":{\"type\":\"react-page\",\"source\":\"const a = 2;\"}}"));
        Assertions.assertNotEquals(source, PagePublicationDigest.digest(draft));
    }

    @Test
    void digestSerializesUnfinishedFieldsWithoutRunningDefinitionValidation() {
        JSONObject content = JSONObject.of("pageDefinition", "unfinished-definition",
                "dataStructure", JSONArray.of("unfinished-data"));
        String original = content.toJSONString();
        String digest = Assertions.assertDoesNotThrow(() -> PagePublicationDigest.digest(content));
        Assertions.assertEquals(digest, PagePublicationDigest.digest(content));
        Assertions.assertEquals(original, content.toJSONString());
        content.put("pageDefinition", "another-unfinished-definition");
        Assertions.assertNotEquals(digest, PagePublicationDigest.digest(content));
    }

    @Test
    void publicationCopiesTenantAndIsIdempotentEvenAfterNoOpSave() {
        PageDefine published = manager.publishPageDraft("p1", "publisher", PagePublicationDigest.digest(draft));
        Assertions.assertEquals("tenant", published.getTopUnit());
        Assertions.assertEquals(draft.getPageDefinition(), published.getPageDefinition());
        Date timestamp = published.getPublishTime();
        published.setTopUnit(null); // Older formal copies did not copy tenant metadata.
        Mockito.when(definitions.getObjectById("p1")).thenReturn(published);
        draft.setLastUpdateTime(new Date(timestamp.getTime() + 1000));
        Assertions.assertSame(published, manager.publishPageDraft("p1", "someone"));
        Assertions.assertEquals(timestamp, published.getPublishTime());
        Assertions.assertEquals("tenant", published.getTopUnit());
        Mockito.verify(definitions).updateObject(Mockito.eq(new String[]{"topUnit"}), Mockito.same(published));
        Mockito.verify(definitions, Mockito.times(1)).saveNewObject(Mockito.any(PageDefine.class));
        Mockito.verify(definitions, Mockito.never()).updateObject(Mockito.any(PageDefine.class));
    }

    @Test
    void publicationPreservesReactAndMobileParameterContractsAndDefaults() {
        for (String surface : List.of("react-page", "mobile")) {
            JSONObject definition = JSON.parseObject("{\"body\":[],\"paramsSchema\":{\"filter\":{\"kind\":\"object\",\"properties\":{\"ids\":{\"kind\":\"array\",\"items\":{\"kind\":\"string\"}}}}}}");
            if ("mobile".equals(surface)) definition.put("surface", "mobile");
            else definition.put("config", JSON.parseObject("{\"type\":\"react-page\",\"source\":\"export default function Page() { return null; }\"}"));
            draft.setPageDefinition(definition);
            draft.setDataStructure(JSON.parseObject("{\"params\":{\"filter\":{\"ids\":[\"sample\"]}},\"state\":{\"preserved\":true}}"));
            PageDefine published = manager.publishPageDraft("p1", "publisher", PagePublicationDigest.digest(draft));
            Assertions.assertEquals(definition, published.getPageDefinition());
            Assertions.assertEquals(draft.getDataStructure(), published.getDataStructure());
        }
    }

    @Test
    void publishedObjectsKeepNullMembersAndDoNotShareMutableDraftObjects() {
        draft.setDataStructure(JSONObject.of("state", JSONObject.of("nullable", null, "value", 1)));
        draft.setAppPageDefinition(JSONObject.of("body", JSONObject.of("text", "mobile")));
        PageDefine published = manager.publishPageDraft("p1", "publisher");
        Assertions.assertTrue(published.getDataStructure().getJSONObject("state").containsKey("nullable"));
        Assertions.assertNotSame(draft.getDataStructure(), published.getDataStructure());
        Assertions.assertNotSame(draft.getPageDefinition(), published.getPageDefinition());
        Assertions.assertNotSame(draft.getAppPageDefinition(), published.getAppPageDefinition());
        String digest = PagePublicationDigest.digest(published);
        draft.getDataStructure().getJSONObject("state").put("value", 2);
        draft.getPageDefinition().getJSONObject("body").put("id", "changed");
        draft.getAppPageDefinition().getJSONObject("body").put("text", "changed");
        Assertions.assertEquals(digest, PagePublicationDigest.digest(published));
        Assertions.assertNotEquals(digest, PagePublicationDigest.digest(draft));
        published.getDataStructure().getJSONObject("state").remove("nullable");
        Assertions.assertNotEquals(digest, PagePublicationDigest.digest(published));
    }

    @Test
    void reactPagesWithoutSourceCannotBePublished() {
        draft.setPageDefinition(JSONObject.of("config", JSONObject.of("type", "react-page", "source", " \n")));
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("p1", "publisher"));
        Mockito.verify(definitions, Mockito.never()).saveNewObject(Mockito.any(PageDefine.class));
    }

    @Test
    void checksTheDraftAgainInsideTheWorkspaceLock() {
        draft.setTopUnit(null);
        String expected = PagePublicationDigest.digest(draft);
        Mockito.doAnswer(invocation -> {
            draft.setDataStructure(JSON.parseObject("{\"state\":{\"new\":true}}"));
            return null;
        }).when(documents).lockDocument("app", null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        ObjectException failure = Assertions.assertThrows(ObjectException.class,
            () -> manager.publishPageDraft("p1", "publisher", expected));
        Assertions.assertEquals(409, failure.getExceptionCode());
        Mockito.verify(drafts, Mockito.times(2)).getObjectById("p1");
        Mockito.verifyNoInteractions(definitions);
        Assertions.assertNull(draft.getTopUnit());
        Mockito.verify(drafts, Mockito.never()).updateObject(Mockito.any(String[].class), Mockito.any(PageDraft.class));
    }

    @Test
    void returnsMetadataOnlyAndUsesActualDefinitionRatherThanPublishTime() {
        draft.setPublishTime(new Date());
        PagePublicationStatus unpublished = manager.listPublicationStatus("app").get(0);
        Assertions.assertEquals("unpublished", unpublished.status());
        PageDefine definition = new PageDefine(); definition.copyForm(draft); definition.setPageId("p1");
        Mockito.when(definitions.listPageWithDefByApplicationId("app")).thenReturn(List.of(definition));
        Assertions.assertEquals("published", manager.listPublicationStatus("app").get(0).status());
        draft.setDataStructure(JSON.parseObject("{\"state\":{\"a\":3}}"));
        PagePublicationStatus modified = manager.listPublicationStatus("app").get(0);
        Assertions.assertEquals("modified", modified.status());
        JSONObject json = (JSONObject) JSON.toJSON(modified);
        Assertions.assertFalse(json.containsKey("pageDefinition"));
        Assertions.assertFalse(json.containsKey("dataStructure"));
        Mockito.verify(drafts, Mockito.never()).getObjectById(Mockito.anyString());
        Mockito.verify(definitions, Mockito.never()).getObjectById(Mockito.anyString());
    }

    @Test
    void recycledDraftsCannotPublishButDefinitionDiagnosticsDoNotBlock() {
        draft.setDeleted(true);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("p1", "publisher"));
        Assertions.assertTrue(manager.listPublicationStatus("app").isEmpty());
        draft.setDeleted(false); draft.setPageDefinition(null);
        PageDefine published = manager.publishPageDraft("p1", "publisher");
        Assertions.assertNull(published.getPageDefinition());
        Mockito.verify(definitions).saveNewObject(published);
        Mockito.when(definitions.listPageWithDefByApplicationId("app")).thenReturn(List.of(published));
        Assertions.assertEquals("published", manager.listPublicationStatus("app").get(0).status());
    }

    @Test
    void moduleChangesAndMobileDefinitionChangesRequireRepublishing() {
        draft.setPageDefinition(JSON.parseObject("{\"surface\":\"mobile\",\"body\":[]}"));
        Assertions.assertEquals("mobile", manager.listPublicationStatus("app").get(0).docType());
        String original = PagePublicationDigest.digest(draft);
        draft.setAppPageDefinition(JSON.parseObject("{\"body\":[{\"component\":\"Text\"}]}"));
        Assertions.assertNotEquals(original, PagePublicationDigest.digest(draft));
        draft.setPageDefinition(JSON.parseObject("{\"config\":{\"type\":\"react-page\",\"source\":\"export default Page\",\"modules\":{\"x.ts\":\"export const x=1\"}}}"));
        original = PagePublicationDigest.digest(draft);
        draft.getPageDefinition().getJSONObject("config").getJSONObject("modules").put("x.ts", "export const x=2");
        Assertions.assertNotEquals(original, PagePublicationDigest.digest(draft));
        Assertions.assertEquals("react-page", manager.listPublicationStatus("app").get(0).docType());
    }

    @Test
    void malformedOrdinaryPageConfigIsPublishedWithoutAReactSourcePrecheck() {
        JSONObject definition = new JSONObject();
        definition.put("config", "{unfinished");
        draft.setPageDefinition(definition);

        PageDefine published = manager.publishPageDraft("p1", "publisher");

        Assertions.assertEquals("{unfinished", published.getPageDefinition().getString("config"));
        Mockito.verify(definitions).saveNewObject(published);
        Mockito.when(definitions.listPageWithDefByApplicationId("app")).thenReturn(List.of(published));
        PagePublicationStatus status = manager.listPublicationStatus("app").get(0);
        Assertions.assertEquals("page", status.docType());
        Assertions.assertEquals("published", status.status());
    }
}
