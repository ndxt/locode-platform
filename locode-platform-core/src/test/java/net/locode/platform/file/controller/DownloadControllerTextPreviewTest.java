package net.locode.platform.file.controller;

import com.centit.support.common.ObjectException;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import org.apache.tika.detect.AutoDetectReader;
import org.apache.tika.detect.DefaultEncodingDetector;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.ByteArrayInputStream;
import java.io.StringWriter;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.stream.Stream;

class DownloadControllerTextPreviewTest {
    private final FileLibraryManager libraryManager = Mockito.mock(FileLibraryManager.class);
    @Test
    void runtimeClasspathContainsEncodingDetectionProviders() {
        Assertions.assertFalse(new DefaultEncodingDetector().getDetectors().isEmpty(),
                "Text preview requires Tika EncodingDetector SPI providers at runtime");
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("textDocuments")
    void previewsOriginalTextBytesWithDetectedCharset(String fileName, byte[] bytes,
                                                     String expectedText) throws Exception {
        // Use the real SPI detector and HTTP streaming path, not a mocked charset.
        try (AutoDetectReader reader = new AutoDetectReader(new ByteArrayInputStream(bytes))) {
            StringWriter text = new StringWriter();
            reader.transferTo(text);
            Assertions.assertEquals(expectedText, text.toString());
        }

        FileManager fileManager = Mockito.mock(FileManager.class);
        FileFolderManager folderManager = Mockito.mock(FileFolderManager.class);
        FileStore fileStore = Mockito.mock(FileStore.class);
        FileInfo fileInfo = fileInfo(fileName, bytes.length);
        FileStoreInfo stored = storedFile(bytes.length);
        Mockito.when(fileManager.getFileStoreInfoById(fileInfo.getFileMd5())).thenReturn(stored);
        Mockito.when(fileStore.loadFileStream(stored))
                .thenAnswer(invocation -> new ByteArrayInputStream(bytes));
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/file/download/preview/file");
        MockHttpServletResponse response = new MockHttpServletResponse();

        DownloadController.viewFileInBrowser(fileManager, libraryManager, folderManager, fileStore,
                fileInfo, request, response, false);

        Mockito.verify(folderManager).checkWebAccessFilePower(null, fileInfo);
        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertArrayEquals(bytes, response.getContentAsByteArray());
        Assertions.assertTrue(response.getHeader("Content-Disposition").startsWith("inline;"));
        Assertions.assertTrue(response.getContentType().contains("charset="));
        String decoded = new String(response.getContentAsByteArray(),
                Charset.forName(response.getCharacterEncoding()));
        // A BOM remains in the original response bytes; readers strip it when displaying text.
        Assertions.assertEquals(expectedText, decoded.startsWith("\uFEFF") ? decoded.substring(1) : decoded);
    }

    @Test
    void emptyTextFileHasEmptyBodyWithoutOpeningStorageStream() throws Exception {
        FileManager fileManager = Mockito.mock(FileManager.class);
        FileFolderManager folderManager = Mockito.mock(FileFolderManager.class);
        FileStore fileStore = Mockito.mock(FileStore.class);
        FileInfo fileInfo = fileInfo("empty.txt", 0);
        Mockito.when(fileManager.getFileStoreInfoById(fileInfo.getFileMd5())).thenReturn(storedFile(0));
        MockHttpServletResponse response = new MockHttpServletResponse();

        DownloadController.viewFileInBrowser(fileManager, libraryManager, folderManager, fileStore, fileInfo,
                new MockHttpServletRequest("GET", "/file/download/preview/file"), response, false);

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertArrayEquals(new byte[0], response.getContentAsByteArray());
        Mockito.verify(folderManager).checkWebAccessFilePower(null, fileInfo);
        Mockito.verifyNoInteractions(fileStore);
    }

    @Test
    void deniedPreviewDoesNotReadFileMetadataOrBytes() {
        FileManager fileManager = Mockito.mock(FileManager.class);
        FileFolderManager folderManager = Mockito.mock(FileFolderManager.class);
        FileStore fileStore = Mockito.mock(FileStore.class);
        FileInfo fileInfo = fileInfo("private.txt", 6);
        ObjectException denied = new ObjectException(403, "Access denied");
        Mockito.when(folderManager.checkWebAccessFilePower(null, fileInfo)).thenThrow(denied);

        ObjectException actual = Assertions.assertThrows(ObjectException.class,
                () -> DownloadController.viewFileInBrowser(fileManager, libraryManager, folderManager, fileStore, fileInfo,
                        new MockHttpServletRequest("GET", "/file/download/preview/file"),
                        new MockHttpServletResponse(), false));

        Assertions.assertSame(denied, actual);
        Mockito.verifyNoInteractions(fileManager, fileStore);
    }

    private static Stream<Arguments> textDocuments() {
        String chinese = "中文";
        String csv = "名称,金额\n测试,10\n";
        String legacyDocument = "文件资源预览验证：中文文档内容不应丢失，上传与下载字节保持一致。".repeat(8);
        String ascii = "file resources\n";
        byte[] plainUtf8 = chinese.getBytes(StandardCharsets.UTF_8);
        byte[] utf8Bom = new byte[plainUtf8.length + 3];
        utf8Bom[0] = (byte) 0xEF;
        utf8Bom[1] = (byte) 0xBB;
        utf8Bom[2] = (byte) 0xBF;
        System.arraycopy(plainUtf8, 0, utf8Bom, 3, plainUtf8.length);
        return Stream.of(
                Arguments.of("short-utf8.txt", plainUtf8, chinese),
                Arguments.of("chinese-utf8.csv", csv.getBytes(StandardCharsets.UTF_8), csv),
                Arguments.of("chinese-gb18030.txt", legacyDocument.getBytes(Charset.forName("GB18030")), legacyDocument),
                Arguments.of("ascii.txt", ascii.getBytes(StandardCharsets.US_ASCII), ascii),
                Arguments.of("utf8-bom.txt", utf8Bom, chinese),
                Arguments.of("utf16-bom.txt", chinese.getBytes(StandardCharsets.UTF_16), chinese));
    }

    private static FileInfo fileInfo(String fileName, long size) {
        FileInfo fileInfo = new FileInfo();
        fileInfo.setFileId("file");
        fileInfo.setFileMd5("content-md5");
        fileInfo.setFileName(fileName);
        fileInfo.setFileSize(size);
        return fileInfo;
    }

    private static FileStoreInfo storedFile(long size) {
        FileStoreInfo stored = new FileStoreInfo();
        stored.setFileMd5("content-md5");
        stored.setFileSize(size);
        return stored;
    }
}
