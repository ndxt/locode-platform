package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.utils.ApiDescription;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;

class OptApiDraftDescriptionValidationTest {
    private OptApiInfoManagerImpl manager;
    private OptApiDraftDao drafts;

    @BeforeEach
    void setUp() {
        manager = new OptApiInfoManagerImpl();
        drafts = Mockito.mock(OptApiDraftDao.class);
        ArtifactModuleResolver modules = Mockito.mock(ArtifactModuleResolver.class);
        ReflectionTestUtils.setField(manager, "optApiDraftDao", drafts);
        ReflectionTestUtils.setField(manager, "artifactModuleResolver", modules);
        Mockito.when(drafts.getObjectById("api")).thenReturn(draft("existing"));
        Mockito.when(modules.resolveApiModule("app", "orders")).thenReturn("orders");
        Mockito.when(modules.resolveApiModule("app", "orders", "orders")).thenReturn("orders");
    }

    private OptApiDraft draft(String description) {
        OptApiDraft draft = new OptApiDraft();
        draft.setOptApiId("api");
        draft.setApplicationId("app");
        draft.setModuleId("orders");
        draft.setOptDesc(description);
        return draft;
    }

    @Test
    void rejectsOverlongIdentityBeforeDraftStorageWithoutChangingIt() {
        OptApiDraft incoming = draft("unchanged");
        String id = "R05_mini_g4_1025_full_paged_merge";
        Assertions.assertEquals(33, id.length());
        incoming.setOptApiId(id);
        ObjectException rejected = Assertions.assertThrows(ObjectException.class,
                () -> manager.createOptApiDraft(incoming));
        Assertions.assertEquals(ObjectException.DATA_VALIDATE_ERROR, rejected.getExceptionCode());
        Assertions.assertThrows(ObjectException.class, () -> manager.saveOptApiDraft(incoming));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateOptApiDraft(incoming));
        Assertions.assertEquals(id, incoming.getOptApiId());
        Mockito.verify(drafts, Mockito.never()).saveNewObject(Mockito.any());
        Mockito.verify(drafts, Mockito.never()).updateObject(Mockito.any());
    }

    @Test
    void acceptsTheNativeBoundaryAndRetainsExistingShortIdentities() {
        OptApiDraft incoming = draft("unchanged");
        incoming.setOptApiId("a".repeat(32));
        manager.createOptApiDraft(incoming);
        Assertions.assertEquals("a".repeat(32), incoming.getOptApiId());
        Mockito.verify(drafts).saveNewObject(incoming);
        OptApiDraft existing = draft("updated");
        manager.updateOptApiDraft(existing);
        Assertions.assertEquals("api", existing.getOptApiId());
        Mockito.verify(drafts).updateObject(existing);
    }

    @Test
    void overlongCreateAndUpdateStoreTheDisplayPrefixWithoutRejecting() {
        OptApiDraft created = draft("长".repeat(257));
        Assertions.assertSame(created, manager.createOptApiDraft(created));
        Assertions.assertEquals("长".repeat(256), created.getOptDesc());
        Mockito.verify(drafts).saveNewObject(created);
        OptApiDraft updated = draft("x".repeat(1000));
        Assertions.assertSame(updated, manager.saveOptApiDraft(updated));
        Assertions.assertEquals("x".repeat(256), updated.getOptDesc());
        Mockito.verify(drafts).updateObject(updated);
        OptApiDraft withoutId = draft("中".repeat(258));
        withoutId.setOptApiId(null);
        manager.saveOptApiDraft(withoutId);
        Assertions.assertNotNull(withoutId.getOptApiId());
        Assertions.assertEquals("中".repeat(256), withoutId.getOptDesc());
        Mockito.verify(drafts).saveNewObject(withoutId);
    }

    @Test
    void exactBoundaryAndOmittedDescriptionsAreUnchanged() {
        for (String description : new String[]{null, "", "说".repeat(256), "😀".repeat(128)}) {
            OptApiDraft incoming = draft(description);
            manager.updateOptApiDraft(incoming);
            Assertions.assertEquals(description, incoming.getOptDesc());
            Mockito.verify(drafts).updateObject(incoming);
        }
    }

    @Test
    void truncationNeverSplitsASurrogatePairAndMatchesActualH2Storage() throws Exception {
        try (Connection connection = DriverManager.getConnection("jdbc:h2:mem:api_description_normalization")) {
            connection.createStatement().execute("create table description_probe(opt_desc varchar(256))");
            try (PreparedStatement insert = connection.prepareStatement("insert into description_probe values(?)")) {
                for (String description : new String[]{"😀".repeat(129), "a".repeat(255) + "😀tail",
                        "a".repeat(254) + "😀tail", "中".repeat(257), "x".repeat(257)}) {
                    OptApiDraft incoming = draft(description);
                    manager.createOptApiDraft(incoming);
                    String normalized = incoming.getOptDesc();
                    Assertions.assertTrue(normalized.length() <= 256);
                    Assertions.assertTrue(description.startsWith(normalized));
                    Assertions.assertFalse(Character.isHighSurrogate(normalized.charAt(normalized.length() - 1)));
                    Assertions.assertEquals(normalized, ApiDescription.truncate(normalized));
                    insert.setString(1, normalized);
                    Assertions.assertEquals(1, insert.executeUpdate());
                }
                Assertions.assertEquals("a".repeat(255), ApiDescription.truncate("a".repeat(255) + "😀tail"));
                Assertions.assertEquals("a".repeat(254) + "😀", ApiDescription.truncate("a".repeat(254) + "😀tail"));
            }
        }
    }

    @Test
    void canonicalEditorMirrorMatchesWhileExecutableAndDetailedMetadataRemainWhole() {
        String full = "detailed".repeat(80);
        JSONObject executable = JSONObject.of("description", full, "nodes", JSONObject.of("scriptText", full, "sql", full));
        JSONObject metadata = JSONObject.of("requestBody", JSONObject.of("description", full),
                "responses", JSONObject.of("description", full));
        OptApiDraft incoming = draft("a".repeat(255) + "😀tail");
        incoming.setDataOptDescJson(executable);
        incoming.setExtProps(metadata);
        incoming.setSchemaProps(JSONObject.of("meta", JSONObject.of("unrelated", full),
                "gatewayEditorDocument", JSONObject.of("meta", JSONObject.of("optDesc", full),
                "nodes", JSONObject.of("scriptText", full))));
        manager.createOptApiDraft(incoming);
        Assertions.assertEquals(incoming.getOptDesc(), incoming.getSchemaProps().getJSONObject("gatewayEditorDocument")
                .getJSONObject("meta").getString("optDesc"));
        Assertions.assertSame(executable, incoming.getDataOptDescJson());
        Assertions.assertSame(metadata, incoming.getExtProps());
        Assertions.assertFalse(incoming.getSchemaProps().getJSONObject("meta").containsKey("optDesc"));
        Assertions.assertEquals(full, executable.getString("description"));
        Assertions.assertEquals(full, incoming.getSchemaProps().getJSONObject("gatewayEditorDocument")
                .getJSONObject("nodes").getString("scriptText"));
    }
    @Test
    void normalizedIdentityRoundTripsThroughTheNativeCapacity() throws Exception {
        try (Connection connection = DriverManager.getConnection("jdbc:h2:mem:api_identity_capacity")) {
            connection.createStatement().execute("create table F_OPT_API_DRAFT(OPT_API_ID varchar(32) primary key)");
            Mockito.doAnswer(call -> {
                OptApiDraft value = call.getArgument(0);
                try (PreparedStatement insert = connection.prepareStatement("insert into F_OPT_API_DRAFT values(?)")) {
                    insert.setString(1, value.getOptApiId());
                    Assertions.assertEquals(1, insert.executeUpdate());
                }
                return null;
            }).when(drafts).saveNewObject(Mockito.any());
            for (String supplied : new String[]{"short", "a".repeat(22), "Z".repeat(32), "  " + "Q".repeat(32) + "  ", null, " \t "}) {
                OptApiDraft value = draft("Identity capacity");
                value.setOptApiId(supplied);
                manager.createOptApiDraft(value);
                String expected = supplied == null || supplied.trim().isEmpty()
                        ? value.getOptApiId() : supplied.trim();
                Assertions.assertEquals(expected, value.getOptApiId());
                try (PreparedStatement read = connection.prepareStatement("select OPT_API_ID from F_OPT_API_DRAFT where OPT_API_ID=?")) {
                    read.setString(1, expected);
                    try (var rows = read.executeQuery()) {
                        Assertions.assertTrue(rows.next());
                        Assertions.assertEquals(expected, rows.getString(1));
                    }
                }
            }
            OptApiDraft tooLong = draft("Not stored");
            tooLong.setOptApiId("  " + "x".repeat(33) + "  ");
            Assertions.assertThrows(ObjectException.class, () -> manager.createOptApiDraft(tooLong));
        }
    }

    @Test
    void updateLooksUpAndStoresTheTrimmedExistingIdentity() {
        OptApiDraft input = draft("Updated");
        input.setOptApiId("  api  ");
        manager.updateOptApiDraft(input);
        Assertions.assertEquals("api", input.getOptApiId());
        Mockito.verify(drafts).getObjectById("api");
        Mockito.verify(drafts).updateObject(input);
        Mockito.verify(drafts, Mockito.never()).getObjectById("  api  ");
    }

}
