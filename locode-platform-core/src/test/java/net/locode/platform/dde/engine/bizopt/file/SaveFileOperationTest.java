package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.InputStream;

class SaveFileOperationTest {
    private static final String APPLICATION = "project";
    private static final String TENANT = "project-tenant";
    private static final String NODE = "save";
    private static final byte[] CONTENT = {1, 2, 3};

    private final SaveFileOperation operation = new SaveFileOperation();
    private final FileManager files = Mockito.mock(FileManager.class);
    private final FileLibraryManager libraries = Mockito.mock(FileLibraryManager.class);
    private final FileFolderManager folders = Mockito.mock(FileFolderManager.class);
    private final FileLibraryInfo library = new FileLibraryInfo();
    private final DataOptContext context = Mockito.mock(DataOptContext.class);

    @BeforeEach
    void setUp() throws Exception {
        IOptApiInfo api = Mockito.mock(IOptApiInfo.class);
        Mockito.when(api.getApplicationId()).thenReturn(APPLICATION);
        Mockito.when(api.getTopUnit()).thenReturn(TENANT);
        Mockito.when(context.getOptApiInfo()).thenReturn(api);
        Mockito.when(context.getCurrentUserCode()).thenReturn("uploader");
        library.setLibraryId(APPLICATION);
        library.setTopUnit(TENANT);
        Mockito.when(libraries.getFileLibraryInfoById(APPLICATION)).thenReturn(library);
        Mockito.when(files.saveFile(Mockito.any(FileInfo.class), Mockito.any(InputStream.class)))
                .thenAnswer(call -> {
                    InputStream content = call.getArgument(1);
                    Assertions.assertArrayEquals(CONTENT, content.readAllBytes());
                    FileInfo info = call.getArgument(0);
                    return info.getFileId() == null ? "new-file" : info.getFileId();
                });
        ReflectionTestUtils.setField(operation, "fileManager", files);
        ReflectionTestUtils.setField(operation, "fileLibraryManager", libraries);
        ReflectionTestUtils.setField(operation, "fileFolderManager", folders);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = "  ")
    void missingOrBlankFolderPathSavesToTheProjectsAttachmentsFolder(String path) throws Exception {
        stubFolder("attachments", "attachments-folder");

        FileInfo result = run(file(path));

        Assertions.assertEquals("new-file", result.getFileId());
        Assertions.assertEquals("attachments-folder", result.getFolderId());
        Assertions.assertEquals("attachments", result.getFolderPath());
        Assertions.assertEquals(APPLICATION, result.getLibraryId());
        Assertions.assertEquals(TENANT, result.getTopUnit());
    }

    @Test
    void existingFileUpdateUsesTheConfiguredProjectFolderAndKeepsItsId() throws Exception {
        stubFolder("attachments/reports", "reports-folder");
        FileInfo existing = new FileInfo();
        existing.setLibraryId(APPLICATION);
        existing.setTopUnit(TENANT);
        Mockito.when(files.getFileInfoById("existing")).thenReturn(existing);
        JSONObject file = file("/attachments/reports/");
        file.put("fileId", "existing");

        FileInfo result = run(file);

        Assertions.assertEquals("existing", result.getFileId());
        Assertions.assertEquals("reports-folder", result.getFolderId());
        Assertions.assertEquals("attachments/reports", result.getFolderPath());
    }

    @Test
    void rejectsANonexistentTargetWithoutStoringTheContent() {
        Assertions.assertThrows(ObjectException.class, () -> run(file("attachments/missing")));
        Mockito.verifyNoInteractions(files);
    }

    @Test
    void rejectsAnUpdateToAFileFromAnotherApplication() throws Exception {
        stubFolder("attachments", "attachments-folder");
        FileInfo existing = new FileInfo();
        existing.setLibraryId("other-project");
        existing.setTopUnit(TENANT);
        Mockito.when(files.getFileInfoById("foreign-file")).thenReturn(existing);
        JSONObject file = file(null);
        file.put("fileId", "foreign-file");

        Assertions.assertThrows(ObjectException.class, () -> run(file));
        Mockito.verify(files, Mockito.never()).saveFile(Mockito.any(), Mockito.any());
    }

    private void stubFolder(String path, String id) {
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId(id);
        folder.setLibraryId(APPLICATION);
        Mockito.when(folders.getFileFolderByPath(library, path)).thenReturn(folder);
        Mockito.when(folders.getFileFolderPath(folder)).thenReturn(path);
    }

    private static JSONObject file(String path) {
        JSONObject file = JSONObject.of("fileName", "report.xlsx", "fileContent", CONTENT);
        if (path != null) file.put("folderPath", path);
        return file;
    }

    private FileInfo run(JSONObject file) throws Exception {
        OptNode node = new OptNode(JSONObject.of("id", NODE, "type", "fileSave",
                "callParams", JSONObject.of("fileInfo", file)));
        BizModel model = new BizModel();
        operation.runOpt(model, node, context);
        return (FileInfo) model.getDataSet(NODE);
    }
}
