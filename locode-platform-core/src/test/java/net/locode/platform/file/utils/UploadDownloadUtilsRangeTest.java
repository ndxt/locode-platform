package net.locode.platform.file.utils;

import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpServletRequest;

import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;

class UploadDownloadUtilsRangeTest {
    @TempDir
    Path directory;

    @Test
    void partialRangesAssembleDeclaredBytesAndVerifyContentHash() throws Exception {
        Path partial = directory.resolve("partial");
        String md5 = HexFormat.of().formatHex(MessageDigest.getInstance("MD5").digest("abcdef".getBytes()));
        Assertions.assertEquals(3, UploadDownloadUtils.uploadRange(partial.toString(),
                new ByteArrayInputStream("abc".getBytes()), md5, 6, request("bytes 0-2/6")));
        Assertions.assertEquals(6, UploadDownloadUtils.uploadRange(partial.toString(),
                new ByteArrayInputStream("def".getBytes()), md5, 6, request("bytes 3-5/6")));
        Assertions.assertEquals("abcdef", Files.readString(partial));
        Path corrupt = directory.resolve("corrupt");
        Assertions.assertThrows(ObjectException.class, () -> UploadDownloadUtils.uploadRange(corrupt.toString(),
                new ByteArrayInputStream("abcdeg".getBytes()), md5, 6, request("bytes 0-5/6")));
        Assertions.assertFalse(Files.exists(corrupt));
    }

    @Test
    void badRangeCannotAppendBeyondItsDeclaredPartOrDamageExistingPartial() throws Exception {
        Path partial = directory.resolve("partial");
        Files.writeString(partial, "abc");
        Assertions.assertThrows(ObjectException.class, () -> UploadDownloadUtils.uploadRange(partial.toString(),
                new ByteArrayInputStream("defgh".getBytes()), "md5", 6, request("bytes 3-5/6")));
        Assertions.assertEquals("abc", Files.readString(partial));
        Assertions.assertThrows(ObjectException.class, () -> UploadDownloadUtils.uploadRange(partial.toString(),
                new ByteArrayInputStream("de".getBytes()), "md5", 6, request("bytes 3-5/6")));
        Assertions.assertEquals("abc", Files.readString(partial));
        Assertions.assertThrows(ObjectException.class, () -> UploadDownloadUtils.uploadRange(partial.toString(),
                new ByteArrayInputStream("def".getBytes()), "md5", 6, request("bytes 3-5/9")));
    }

    private MockHttpServletRequest request(String range) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Content-Range", range);
        return request;
    }
}
