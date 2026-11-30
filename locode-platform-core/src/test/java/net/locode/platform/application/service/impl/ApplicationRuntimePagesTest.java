package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Change;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Decision;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.application.utils.WorkspaceReferences;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.impl.PageDefineManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

class ApplicationRuntimePagesTest {
    @Test void referencesAreAtomicAndRejectLegacyOrIncompleteValues() {
        for (Object value : new Object[]{"default", "", JSONObject.of("source", "platform"),
                JSONObject.of("id", "page"), JSONObject.of("source", "builtin", "id", "framework-default"),
                JSONObject.of("source", "unknown", "id", "page"), JSONObject.of("source", "platform", "id", " page "),
                JSONObject.of("source", "platform", "id", "page", "other", true)}) {
            Assertions.assertThrows(ObjectException.class,
                    () -> ApplicationConfigurationFields.validateRuntimePatch(JSONObject.of("loginPage", value)));
        }
        JSONObject original = JSONObject.of("loginPage", JSONObject.of("source", "platform", "id", "page", "oldExtension", true),
                "im", JSONObject.of("enabled", true, "retained", "yes"));
        JSONObject patch = JSONObject.of("loginPage", JSONObject.of("source", "builtin", "id", "login-default"), "im", JSONObject.of("enabled", false));
        JSONObject merged = ApplicationConfigurationFields.merge(original, patch);
        Assertions.assertEquals(patch.getJSONObject("loginPage"), merged.getJSONObject("loginPage"));
        Assertions.assertEquals("yes", merged.getJSONObject("im").getString("retained"));
        Assertions.assertEquals("page", original.getJSONObject("loginPage").getString("id"));
        Assertions.assertEquals("framework-default", ApplicationConfigurationFields.defaultRuntimePages(null).getJSONObject("frameworkPage").getString("id"));
    }

    @Test void platformBindingsRequireRealIdsInSameApplicationAndActiveDraftsOrFormalPages() {
        ApplicationRuntimePageValidator validator = new ApplicationRuntimePageValidator();
        PageDraftDao drafts = Mockito.mock(PageDraftDao.class); PageDefineDao pages = Mockito.mock(PageDefineDao.class);
        ReflectionTestUtils.setField(validator, "pageDraftDao", drafts); ReflectionTestUtils.setField(validator, "pageDefineDao", pages);
        PageDraft draft = new PageDraft(); draft.setPageId("page"); draft.setApplicationId("A"); draft.setDeleted(false);
        Mockito.when(drafts.getObjectById("page")).thenReturn(draft);
        JSONObject setup = JSONObject.of("loginPage", JSONObject.of("source", "platform", "id", "page"), "pageCode", "page");
        validator.validate("A", setup);
        draft.setApplicationId("B"); Assertions.assertThrows(ObjectException.class, () -> validator.validate("A", setup));
        draft.setApplicationId("A"); draft.setDeleted(true); Assertions.assertThrows(ObjectException.class, () -> validator.validate("A", setup));
        Mockito.when(drafts.getObjectById("page")).thenReturn(null);
        PageDefine formal = new PageDefine(); formal.setPageId("page"); formal.setApplicationId("A"); formal.setDeleted(false);
        Mockito.when(pages.getObjectById("page")).thenReturn(formal); validator.validate("A", setup);
        Assertions.assertThrows(ObjectException.class, () -> ApplicationRuntimePageValidator.assertNotBound(setup, "page"));
        ApplicationRuntimePageValidator.assertNotBound(ApplicationConfigurationFields.defaultRuntimePages(null), "login-default");
    }

    @Test void businessAssistantFrameworkUsesTheFrameworkReferenceWithoutChangingAssistantPolicy() {
        JSONObject policy = JSONObject.of("enabled", false);
        JSONObject reference = JSONObject.of("source", "builtin", "id", "framework-assistant");
        JSONObject patch = JSONObject.of("frameworkPage", reference);
        ApplicationConfigurationFields.validateRuntimePatch(patch);
        Assertions.assertThrows(ObjectException.class, () -> ApplicationConfigurationFields.validateRuntimePatch(
                JSONObject.of("loginPage", reference)));
        Assertions.assertThrows(ObjectException.class, () -> ApplicationConfigurationFields.validateRuntimePatch(
                JSONObject.of("frameworkPage", JSONObject.of("source", "builtin", "id", "optAgent"))));

        JSONObject merged = ApplicationConfigurationFields.merge(JSONObject.of("optAgent", policy), patch);
        Assertions.assertEquals(reference, merged.getJSONObject("frameworkPage"));
        Assertions.assertEquals(policy, merged.getJSONObject("optAgent"));
        Assertions.assertTrue(ApplicationConfigurationFields.platformPageBindings(merged).isEmpty());
    }

    @Test void snapshotAndWorkspaceMapOnlyPlatformIdsAtTheirDeclaredPaths() {
        JSONObject setup = JSONObject.of("loginPage", JSONObject.of("source", "builtin", "id", "login-default"),
                "frameworkPage", JSONObject.of("source", "platform", "id", "framework"), "pageCode", "entry");
        JSONObject body = JSONObject.of("applicationId", "A", "appSetUp", setup);
        var refs = ProjectSnapshotReferences.extract(new SnapshotDefinition("application", JSONObject.of("applicationId", "A"), "CURRENT", null, null, "PROJECT", body));
        Assertions.assertEquals(2, refs.size());
        Assertions.assertTrue(refs.stream().anyMatch(ref -> "$.appSetUp.frameworkPage.id".equals(ref.path())));
        ProjectImportDeclaredPath.replace(body, "$.appSetUp.frameworkPage.id", "framework", "target-framework");
        Assertions.assertEquals("target-framework", setup.getJSONObject("frameworkPage").getString("id"));
        JSONObject rewritten = (JSONObject) WorkspaceReferences.rewrite(body, Map.of("page", Map.of("entry", "target-entry", "target-framework", "final-framework", "login-default", "wrong")));
        Assertions.assertEquals("login-default", rewritten.getJSONObject("appSetUp").getJSONObject("loginPage").getString("id"));
        Assertions.assertEquals("final-framework", rewritten.getJSONObject("appSetUp").getJSONObject("frameworkPage").getString("id"));
        Assertions.assertEquals("target-entry", rewritten.getJSONObject("appSetUp").getString("pageCode"));
    }

    @Test void schemaFrameworkRequiresOneDeclaredOutletWithoutCountingProse() {
        JSONObject framework = JSONObject.of("body", JSONObject.of("component", "Container", "children", JSONArray.of(JSONObject.of("component", "ApplicationOutlet"))));
        ApplicationConfigurationFields.validateFrameworkDefinition(framework);
        Assertions.assertThrows(ObjectException.class, () -> ApplicationConfigurationFields.validateFrameworkDefinition(JSONObject.of("body", JSONObject.of("component", "Text", "props", JSONObject.of("text", "ApplicationOutlet")))));
        framework.getJSONObject("body").getJSONArray("children").add(JSONObject.of("component", "ApplicationOutlet"));
        Assertions.assertThrows(ObjectException.class, () -> ApplicationConfigurationFields.validateFrameworkDefinition(framework));
    }

    @Test void recyclingOrPurgingCannotBreakApplicationBindings() {
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class); PageDraftDao drafts = Mockito.mock(PageDraftDao.class);
        PageDefineDao formal = Mockito.mock(PageDefineDao.class); PageDefineManagerImpl manager = new PageDefineManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications); ReflectionTestUtils.setField(manager, "pageDraftDao", drafts); ReflectionTestUtils.setField(manager, "pageDefineDao", formal);
        PageDraft draft = new PageDraft(); draft.setApplicationId("A"); Mockito.when(drafts.getObjectById("page")).thenReturn(draft);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("A"); app.setAppSetUp(JSONObject.of("pageCode", "page"));
        Mockito.when(applications.getApplicationForUpdate("A")).thenReturn(app);
        Assertions.assertThrows(ObjectException.class, () -> manager.moveToRecycleBin("page"));
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteFromRecycleBin("A", List.of("page")));
        Mockito.verify(drafts, Mockito.never()).moveToRecycleBin(Mockito.anyString()); Mockito.verifyNoInteractions(formal);
        app.setAppSetUp(ApplicationConfigurationFields.defaultRuntimePages(null)); manager.moveToRecycleBin("page");
        Mockito.verify(drafts).moveToRecycleBin("page"); Mockito.verify(formal).moveToRecycleBin("page");
    }

    @Test void gitRestoreDoesNotRequireApplicationBindingsToBeRewrittenBeforeRemovingADraft() {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("A"); app.setAppSetUp(JSONObject.of("pageCode", "old"));
        ProjectRestoreDraftWriter writer = new ProjectRestoreDraftWriter();
        TypedKey page = TypedKey.of("page", JSONObject.of("pageId", "old")), application = TypedKey.of("application", JSONObject.of("applicationId", "A"));
        Change remove = new Change(page, Decision.REMOVE, "0".repeat(64));
        Assertions.assertDoesNotThrow(() -> writer.assertSafeChanges(app, List.of(remove), Map.of(), null, false));
        JSONObject body = JSONObject.of("applicationId", "A", "appSetUp", ApplicationConfigurationFields.defaultRuntimePages(null));
        ProjectImportDefinition source = new ProjectImportDefinition(application, "CURRENT", null, "PROJECT", null, body.toJSONString());
        writer.assertSafeChanges(app, List.of(remove, new Change(application, Decision.UPDATE, "0".repeat(64))), Map.of(application, source), null, false);
    }
}
