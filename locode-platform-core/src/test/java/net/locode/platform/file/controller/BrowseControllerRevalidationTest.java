package net.locode.platform.file.controller;

import com.centit.support.common.ObjectException;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

class BrowseControllerRevalidationTest {
    private final FileManager files = Mockito.mock(FileManager.class);
    private final FileLibraryManager libraries = Mockito.mock(FileLibraryManager.class);
    private final FileStore storage = Mockito.mock(FileStore.class);
    private final BrowseController controller = new BrowseController();

    @BeforeEach
    void setup() {
        ReflectionTestUtils.setField(controller, "fileManager", files);
        ReflectionTestUtils.setField(controller, "fileLibraryManager", libraries);
        ReflectionTestUtils.setField(controller, "fileStore", storage);
    }

    @Test
    void pathSegmentsDecodeReservedCharactersWithoutTurningPlusIntoSpace() {
        var parsed = BrowseController.splitFileUri("/apis/locode/file/browse/lib/static/a+b/%E6%A8%A1%20%2B%23%25.png");

        Assertions.assertEquals("lib", parsed.getLeft());
        Assertions.assertEquals(List.of("static", "a+b"), parsed.getMiddle());
        Assertions.assertEquals("模 +#%.png", parsed.getRight());
    }

    @Test
    void unchangedPathRechecksPermissionThenResponds304WithoutReadingBytes() throws Exception {
        FileInfo first = select("old", "old");
        MockHttpServletResponse initial = preview(null, null, null);
        String tag = initial.getHeader("ETag");
        Mockito.clearInvocations(files, libraries, storage);

        MockHttpServletResponse unchanged = preview(tag, null, null);

        Assertions.assertEquals(304, unchanged.getStatus());
        Assertions.assertEquals("private, no-cache", unchanged.getHeader("Cache-Control"));
        Assertions.assertEquals(0, unchanged.getContentAsByteArray().length);
        Mockito.verify(libraries).checkWebAccessFilePower(null, first);
        Mockito.verifyNoInteractions(storage);
        Mockito.verify(files, Mockito.never()).getFileStoreInfoById(Mockito.any());
    }

    @Test
    void samePathWithANewerUploadReturnsNewBytesAndANewValidator() throws Exception {
        select("old", "old");
        MockHttpServletResponse initial = preview(null, null, null);
        select("new", "new");

        MockHttpServletResponse updated = preview(initial.getHeader("ETag"), "bytes=1-", initial.getHeader("ETag"));

        Assertions.assertEquals(200, updated.getStatus());
        Assertions.assertEquals("new", updated.getContentAsString());
        Assertions.assertNotEquals(initial.getHeader("ETag"), updated.getHeader("ETag"));
        Assertions.assertNull(updated.getHeader("Content-Range"));
    }

    @Test
    void revokedAccessCannotBeBypassedWithACachedValidator() throws Exception {
        FileInfo file = select("old", "old");
        String tag = preview(null, null, null).getHeader("ETag");
        Mockito.when(libraries.checkWebAccessFilePower(null, file))
                .thenThrow(new ObjectException(403, "denied"));

        Assertions.assertThrows(ObjectException.class, () -> preview(tag, null, null));
    }

    @Test
    void rangeOnAnEmptyPathResourceIsUnsatisfiableWithoutReadingStorage() throws Exception {
        select("empty", "");

        MockHttpServletResponse response = preview(null, "bytes=0-0", null);

        Assertions.assertEquals(416, response.getStatus());
        Assertions.assertEquals("bytes */0", response.getHeader("Content-Range"));
        Assertions.assertEquals(0, response.getContentAsByteArray().length);
        Mockito.verify(storage, Mockito.never()).loadFileStream(Mockito.any());
    }

    private FileInfo select(String id, String text) throws Exception {
        byte[] content = text.getBytes(StandardCharsets.UTF_8);
        FileInfo file = new FileInfo();
        file.setFileId(id);
        file.setFileName("asset.txt");
        file.setFileMd5(id + "-md5");
        file.setFileSize((long) content.length);
        FileStoreInfo stored = new FileStoreInfo();
        stored.setFileMd5(file.getFileMd5());
        stored.setFileSize(file.getFileSize());
        Mockito.when(files.getLastVersionFileByPath("lib", List.of("static"), "asset.txt"))
                .thenReturn(file);
        Mockito.when(files.getFileStoreInfoById(file.getFileMd5())).thenReturn(stored);
        Mockito.when(storage.loadFileStream(stored)).thenAnswer(invocation -> new ByteArrayInputStream(content));
        return file;
    }

    private MockHttpServletResponse preview(String ifNoneMatch, String range, String ifRange) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/file/browse/lib/static/asset.txt");
        if (ifNoneMatch != null) request.addHeader("If-None-Match", ifNoneMatch);
        if (range != null) request.addHeader("Range", range);
        if (ifRange != null) request.addHeader("If-Range", ifRange);
        MockHttpServletResponse response = new MockHttpServletResponse();
        controller.previewLastVersionFile(request, response);
        return response;
    }
}
