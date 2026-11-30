package net.locode.platform.file.controller;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class FileControllerDirectUnitInheritanceTest {
    private final FileController controller = new FileController();
    private final FileLibraryManager manager = Mockito.mock(FileLibraryManager.class);
    private final FileFolderManager folderManager = Mockito.mock(FileFolderManager.class);
    private final HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
    private FileFolderInfo parent;
    private FileLibraryInfo library;
    private UserInfo user;

    @BeforeEach
    void setup() {
        ReflectionTestUtils.setField(controller, "fileLibraryManager", manager);
        ReflectionTestUtils.setField(controller, "fileFolderManager", folderManager);
        parent = new FileFolderInfo();
        parent.setFolderId("mre_parent");
        parent.setLibraryId("mre_library");
        library = new FileLibraryInfo();
        library.setLibraryId("mre_library");
        library.setTopUnit("mre_tenant");
        user = new UserInfo();
        user.setUserCode("mre_user");
        Mockito.when(folderManager.getFileFolderInfoById("mre_parent")).thenReturn(parent);
        Mockito.when(manager.getFileLibraryInfoById("mre_library")).thenReturn(library);
        Mockito.when(folderManager.checkWebAccessFolderPower(user, parent, "W")).thenReturn(true);
    }

    private FileFolderInfo child() {
        FileFolderInfo child = new FileFolderInfo();
        child.setParentFolder("mre_parent");
        child.setFolderName("合成子目录");
        return child;
    }

    private void create(FileFolderInfo child) {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<OperationLogCenter> logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            controller.createFileFolder(child, request);
        }
    }

    @Test
    void constructorDefaultsUnderDirectInstitutionRootRemainDirect() {
        parent.setReadPower("D");
        parent.setWritePower("D");
        FileFolderInfo child = child();
        Assertions.assertEquals("T", child.getReadPower());
        Assertions.assertEquals("W", child.getWritePower());
        create(child);
        Assertions.assertEquals("D", child.getReadPower());
        Assertions.assertEquals("D", child.getWritePower());
        Mockito.verify(folderManager).saveFileFolderInfo(child);
    }

    @ParameterizedTest
    @CsvSource({"D,D,A,G,D,D", "D,W,U,G,D,G", "T,D,G,A,G,D", "T,W,A,G,A,G"})
    void inheritsOnlyTheParentsDirectDimensions(String parentRead, String parentWrite,
                                                String childRead, String childWrite,
                                                String expectedRead, String expectedWrite) {
        parent.setReadPower(parentRead);
        parent.setWritePower(parentWrite);
        FileFolderInfo child = child();
        child.setReadPower(childRead);
        child.setWritePower(childWrite);
        create(child);
        Assertions.assertEquals(expectedRead, child.getReadPower());
        Assertions.assertEquals(expectedWrite, child.getWritePower());
        Assertions.assertEquals("mre_library", child.getLibraryId());
    }

    @Test
    void nonDirectParentRetainsExistingBlankPowerDefaults() {
        FileFolderInfo child = child();
        child.setReadPower(null);
        child.setWritePower("");
        create(child);
        Assertions.assertEquals("T", child.getReadPower());
        Assertions.assertEquals("W", child.getWritePower());
    }

    @Test
    void directParentDoesNotGrantDirectoryCreationToAnUnauthorizedUser() {
        parent.setReadPower("D");
        parent.setWritePower("D");
        Mockito.when(folderManager.checkWebAccessFolderPower(user, parent, "W")).thenReturn(false);
        FileFolderInfo child = child();
        Assertions.assertThrows(ObjectException.class, () -> create(child));
        Mockito.verify(folderManager, Mockito.never()).saveFileFolderInfo(Mockito.any());
    }
}
