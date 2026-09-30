package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;

import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.SQLException;

class OptApiDraftDescriptionValidationTest {
    private OptApiInfoManagerImpl manager;
    private OptApiDraftDao drafts;
    private ArtifactModuleResolver modules;

    @BeforeEach
    void setUp() {
        manager = new OptApiInfoManagerImpl();
        drafts = Mockito.mock(OptApiDraftDao.class);
        modules = Mockito.mock(ArtifactModuleResolver.class);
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
    void invalidCreateIsRejectedBeforeAnyPersistenceOrModuleMutation() {
        OptApiDraft incoming = draft("长".repeat(257));
        ObjectException error = Assertions.assertThrows(ObjectException.class,
                () -> manager.createOptApiDraft(incoming));
        Assertions.assertEquals(ObjectException.DATA_VALIDATE_ERROR, error.getExceptionCode());
        JSONObject details = (JSONObject) error.getObjectData();
        Assertions.assertEquals("optDesc", details.getString("field"));
        Assertions.assertEquals(256, details.getIntValue("maxLength"));
        Assertions.assertEquals(257, details.getIntValue("actualLength"));
        Assertions.assertFalse(details.toJSONString().contains(incoming.getOptDesc()));
        Assertions.assertFalse(error.getMessage().contains(incoming.getOptDesc()));
        Assertions.assertNull(incoming.getCreateTime());
        Mockito.verifyNoInteractions(drafts, modules);
    }

    @Test
    void invalidUpdateAndSaveDoNotWriteOrChangeTheExistingDraft() {
        OptApiDraft incoming = draft("x".repeat(257));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateOptApiDraft(incoming));
        Assertions.assertThrows(ObjectException.class, () -> manager.saveOptApiDraft(incoming));
        incoming.setOptApiId(null);
        Assertions.assertThrows(ObjectException.class, () -> manager.saveOptApiDraft(incoming));
        Assertions.assertNull(incoming.getOptApiId());
        Mockito.verifyNoInteractions(drafts, modules);
    }

    @Test
    void exactBoundaryIsStoredUnchangedForCreateAndUpdate() {
        OptApiDraft incoming = draft("说".repeat(256));
        Assertions.assertSame(incoming, manager.createOptApiDraft(incoming));
        Assertions.assertSame(incoming, manager.updateOptApiDraft(incoming));
        Assertions.assertEquals("说".repeat(256), incoming.getOptDesc());
        Mockito.verify(drafts).saveNewObject(incoming);
        Mockito.verify(drafts).updateObject(incoming);
    }

    @Test
    void omittedAndEmptyDescriptionsKeepTheExistingPersistenceContract() {
        for (String description : new String[]{null, ""}) {
            OptApiDraft incoming = draft(description);
            manager.updateOptApiDraft(incoming);
            Assertions.assertEquals(description, incoming.getOptDesc());
            Mockito.verify(drafts).updateObject(incoming);
        }
    }

    @Test
    void supplementaryCharactersFollowTheActualH2StorageBoundary() throws Exception {
        String emoji = new String(Character.toChars(0x1f600));
        try (Connection connection = DriverManager.getConnection("jdbc:h2:mem:api_description_validation")) {
            connection.createStatement().execute("create table description_probe(opt_desc varchar(256))");
            try (PreparedStatement insert = connection.prepareStatement("insert into description_probe values(?)")) {
                OptApiDraft allowed = draft(emoji.repeat(128));
                manager.createOptApiDraft(allowed);
                insert.setString(1, allowed.getOptDesc());
                Assertions.assertEquals(1, insert.executeUpdate());

                OptApiDraft rejected = draft(emoji.repeat(129));
                ObjectException error = Assertions.assertThrows(ObjectException.class,
                        () -> manager.createOptApiDraft(rejected));
                Assertions.assertEquals(258, ((JSONObject) error.getObjectData()).getIntValue("actualLength"));
                insert.setString(1, rejected.getOptDesc());
                SQLException storageError = Assertions.assertThrows(SQLException.class, insert::executeUpdate);
                Assertions.assertEquals("22001", storageError.getSQLState());
                Mockito.verify(drafts, Mockito.never()).saveNewObject(rejected);
            }
        }
    }
}
