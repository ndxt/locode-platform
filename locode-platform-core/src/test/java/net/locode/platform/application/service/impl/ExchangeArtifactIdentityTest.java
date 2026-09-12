package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.HashMap;
import java.util.Map;

class ExchangeArtifactIdentityTest {
    private final ExchangeManagerImpl manager = new ExchangeManagerImpl();
    private final Map<String, JSONObject> stored = new HashMap<>();
    private final Map<String, String> sourceIds = new HashMap<>();

    private void setup(String kind) {
        if ("page".equals(kind)) {
            PageDraftDao dao = Mockito.mock(PageDraftDao.class);
            ReflectionTestUtils.setField(manager, "pageDraftDao", dao);
            Mockito.when(dao.findApplicationId(Mockito.anyString())).thenAnswer(call -> owner(call.getArgument(0)));
            Mockito.when(dao.findPageBySourceId(Mockito.eq("target"), Mockito.anyString())).thenAnswer(call -> sourceIds.get(call.getArgument(1)));
            Mockito.when(dao.getObjectById(Mockito.anyString())).thenAnswer(call -> {
                JSONObject value = stored.get(call.getArgument(0));
                return value == null ? null : value.toJavaObject(PageDraft.class);
            });
            Mockito.doAnswer(call -> { save("pageId", call.getArgument(0)); return null; }).when(dao).saveNewObject(Mockito.any(PageDraft.class));
            Mockito.doAnswer(call -> { save("pageId", call.getArgument(0)); return null; }).when(dao).updateObject(Mockito.any(PageDraft.class));
        } else if ("api".equals(kind)) {
            OptApiDraftDao dao = Mockito.mock(OptApiDraftDao.class);
            ReflectionTestUtils.setField(manager, "optApiDraftDao", dao);
            Mockito.when(dao.findApplicationId(Mockito.anyString())).thenAnswer(call -> owner(call.getArgument(0)));
            Mockito.when(dao.findApiBySourceId(Mockito.eq("target"), Mockito.anyString())).thenAnswer(call -> sourceIds.get(call.getArgument(1)));
            Mockito.when(dao.getObjectById(Mockito.anyString())).thenAnswer(call -> {
                JSONObject value = stored.get(call.getArgument(0));
                return value == null ? null : value.toJavaObject(OptApiDraft.class);
            });
            Mockito.doAnswer(call -> { save("optApiId", call.getArgument(0)); return null; }).when(dao).saveNewObject(Mockito.any(OptApiDraft.class));
            Mockito.doAnswer(call -> { save("optApiId", call.getArgument(0)); return null; }).when(dao).updateObject(Mockito.any(OptApiDraft.class));
        } else {
            FlowInfoDao dao = Mockito.mock(FlowInfoDao.class);
            ReflectionTestUtils.setField(manager, "flowInfoDao", dao);
            Mockito.when(dao.findApplicationId(Mockito.anyString())).thenAnswer(call -> owner(call.getArgument(0)));
            Mockito.when(dao.findFlowBySourceId(Mockito.eq("target"), Mockito.anyString())).thenAnswer(call -> sourceIds.get(call.getArgument(1)));
            Mockito.when(dao.getObjectById(Mockito.any(JSONObject.class))).thenAnswer(call -> {
                JSONObject value = stored.get(((JSONObject) call.getArgument(0)).getString("flowCode"));
                if (value != null && value.getIntValue("flowVersion") != 0) return null;
                return value == null ? null : value.toJavaObject(FlowInfo.class);
            });
            Mockito.doAnswer(call -> { save("flowCode", call.getArgument(0)); return null; }).when(dao).saveNewObject(Mockito.any(FlowInfo.class));
            Mockito.doAnswer(call -> { save("flowCode", call.getArgument(0)); return null; }).when(dao).updateObject(Mockito.any(FlowInfo.class));
        }
    }

    private String owner(String id) {
        return stored.containsKey(id) ? stored.get(id).getString("applicationId") : null;
    }

    private void save(String idField, Object object) {
        JSONObject value = (JSONObject) JSON.toJSON(object);
        stored.put(value.getString(idField), value);
        sourceIds.put(value.getString("sourceId"), value.getString(idField));
    }

    private JSONObject input(String kind, String id) {
        return JSONObject.of("pageId", id, "optApiId", id, "flowCode", id, "applicationId", "source",
            "pageName", "同名", "optName", "同名", "flowName", "同名", "moduleId", "category");
    }

    private LeftRightPair<String, String> runImport(String kind, JSONObject input) {
        return switch (kind) {
            case "page" -> manager.importPageDraft("tenant", "target", input, "user");
            case "api" -> manager.importOptApiDraft("tenant", "target", input, "user");
            default -> manager.importFlowDefine("tenant", "target", input, "user");
        };
    }

    @ParameterizedTest
    @ValueSource(strings = {"page", "api", "flow"})
    void crossApplicationImportsKeepDistinctIdentitiesAndRepeatAfterRename(String kind) {
        setup(kind);
        String firstId = runImport(kind, input(kind, "source-one")).getRight();
        String secondId = runImport(kind, input(kind, "source-two")).getRight();
        Assertions.assertNotEquals("source-one", firstId);
        Assertions.assertNotEquals(firstId, secondId);
        JSONObject changed = input(kind, "source-one");
        changed.put("pageName", "改名"); changed.put("optName", "改名"); changed.put("flowName", "改名");
        changed.put("moduleId", "another-category");
        Assertions.assertEquals(firstId, runImport(kind, changed).getRight());
        Assertions.assertEquals(2, stored.size());
        Assertions.assertEquals("source-one", stored.get(firstId).getString("sourceId"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"page", "api", "flow"})
    void sameApplicationIdWinsOverAnUnrelatedSourceMatch(String kind) {
        setup(kind);
        JSONObject existing = input(kind, "stable"); existing.put("applicationId", "target");
        stored.put("stable", existing);
        sourceIds.put("source-key", "another-object");
        JSONObject incoming = input(kind, "stable"); incoming.put("applicationId", "target"); incoming.put("sourceId", "source-key");
        Assertions.assertEquals("stable", runImport(kind, incoming).getRight());
        Assertions.assertFalse(stored.containsKey("another-object"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"page", "api", "flow"})
    void importsCannotSilentlyRestoreExistingDeletedObjects(String kind) {
        setup(kind);
        JSONObject existing = input(kind, "stable"); existing.put("applicationId", "target"); existing.put("deleted", true);
        stored.put("stable", existing);
        Assertions.assertThrows(ObjectException.class, () -> runImport(kind, input(kind, "stable")));
        Assertions.assertTrue(stored.get("stable").getBooleanValue("deleted"));
    }

    @Test
    void publishedOnlyFlowCanCreateDraftWithItsExistingIdentity() {
        setup("flow");
        JSONObject published = input("flow", "published");
        published.put("applicationId", "target"); published.put("flowVersion", 3);
        stored.put("published", published);
        JSONObject incoming = input("flow", "published"); incoming.put("applicationId", "target");
        Assertions.assertEquals("published", runImport("flow", incoming).getRight());
        Assertions.assertEquals(0, stored.get("published").getIntValue("flowVersion"));
        FlowInfoDao dao = (FlowInfoDao) ReflectionTestUtils.getField(manager, "flowInfoDao");
        Mockito.verify(dao).saveNewObject(Mockito.any(FlowInfo.class));
    }
}
