package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.utils.WorkspaceArchive;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

class WorkspaceVersionPackageTest {
    @TempDir Path root;

    private void packageFiles() throws Exception {
        WorkspaceArchive.write(root, WorkspaceArchive.prepare("source", JSONObject.of("version", 1,
            "applicationId", "source", "nodes", new JSONArray()), List.of(), Map.of(), false));
        Files.writeString(root.resolve("application.json"), "{\"applicationId\":\"source\"}");
        Files.writeString(root.resolve("services.json"), "{\"services\":[]}");
        Files.writeString(root.resolve("flowContexts.json"), "{}");
        for (String file : List.of("modules.json", "checkRules.json", "roleFormulas.json"))
            Files.writeString(root.resolve(file), "[]");
    }

    @Test
    void acceptsNewPackageAndRejectsMismatchedRootApplication() throws Exception {
        packageFiles();
        Assertions.assertEquals("source", ApplicationVersionManagerImpl.preflightVersion(root).index().getString("sourceApplicationId"));
        Files.writeString(root.resolve("application.json"), "{\"applicationId\":\"other\"}");
        Assertions.assertThrows(ObjectException.class, () -> ApplicationVersionManagerImpl.preflightVersion(root));
    }

    @Test
    void validatesAttachmentBytesBeforeBusinessImport() throws Exception {
        packageFiles();
        Path files = Files.createDirectories(root.resolve("files/folder"));
        String md5 = "00000000000000000000000000000000";
        Files.writeString(files.resolve(md5 + ".dat"), "changed");
        Files.writeString(root.resolve("files/fileList.json"), JSONArray.of(JSONObject.of("fileId", "file", "fileMd5", md5)).toJSONString());
        Assertions.assertThrows(ObjectException.class, () -> ApplicationVersionManagerImpl.preflightVersion(root));
    }
    @Test
    void draftEntryExportsEmptyConfigurationAndRecordsVersionOnlyAfterSuccess() throws Exception {
        ApplicationVersionManagerImpl manager = new ApplicationVersionManagerImpl();
        var exchange = org.mockito.Mockito.mock(ExchangeManagerImpl.class);
        var artifacts = org.mockito.Mockito.mock(WorkspaceVersionArtifacts.class);
        var git = org.mockito.Mockito.mock(GitRepoManagerImpl.class);
        var versions = org.mockito.Mockito.mock(net.locode.platform.application.dao.ApplicationVersionDao.class);
        var documents = org.mockito.Mockito.mock(net.locode.platform.application.service.ApplicationDocumentManager.class);
        var files = org.mockito.Mockito.mock(net.locode.platform.file.service.FileManager.class);
        org.springframework.test.util.ReflectionTestUtils.setField(manager, "exchangeManager", exchange);
        org.springframework.test.util.ReflectionTestUtils.setField(manager, "versionArtifacts", artifacts);
        org.springframework.test.util.ReflectionTestUtils.setField(manager, "gitRepoManager", git);
        org.springframework.test.util.ReflectionTestUtils.setField(manager, "applicationVersionDao", versions);
        org.springframework.test.util.ReflectionTestUtils.setField(manager, "applicationDocumentManager", documents);
        org.springframework.test.util.ReflectionTestUtils.setField(manager, "fileManager", files);
        var app = new net.locode.platform.application.po.ApplicationInfo();
        app.setApplicationId("source"); app.setTopUnit("tenant");
        org.mockito.Mockito.when(exchange.exportApplicationInfo("source"))
            .thenReturn(com.centit.support.common.LeftRightPair.of(app, List.of()));
        org.mockito.Mockito.when(exchange.exportDataService("source")).thenReturn(JSONObject.of("services", new JSONArray()));
        org.mockito.Mockito.when(exchange.exportTableDesigns(org.mockito.Mockito.any(), org.mockito.Mockito.anyBoolean())).thenReturn(new JSONArray());
        org.mockito.Mockito.when(artifacts.export("source", false)).thenReturn(WorkspaceArchive.prepare("source",
            JSONObject.of("version", 1, "applicationId", "source", "nodes", new JSONArray()), List.of(), Map.of(), false));
        org.mockito.Mockito.when(git.createVersionCommit(org.mockito.Mockito.eq(app), org.mockito.Mockito.any(), org.mockito.Mockito.anyString()))
            .thenAnswer(call -> {
                Assertions.assertNotNull(ApplicationVersionManagerImpl.preflightVersion(call.getArgument(1)));
                return JSONObject.of("commitId", "commit");
            });
        org.mockito.Mockito.when(files.saveFile(org.mockito.Mockito.any(), org.mockito.Mockito.any())).thenReturn("backup");
        var version = new net.locode.platform.application.po.ApplicationVersion();
        version.setApplicationId("source"); version.setVersionLabel("v1");
        Assertions.assertTrue(manager.createVersionFromDraft(version).getBooleanValue("success"));
        Assertions.assertEquals("D", version.getVersionType());
        org.mockito.Mockito.verify(versions).saveNewObject(version);
        org.mockito.Mockito.clearInvocations(versions);
        org.mockito.Mockito.when(artifacts.export("source", false)).thenThrow(new ObjectException("invalid workspace"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createVersionFromDraft(version));
        org.mockito.Mockito.verifyNoInteractions(versions);
    }
}
