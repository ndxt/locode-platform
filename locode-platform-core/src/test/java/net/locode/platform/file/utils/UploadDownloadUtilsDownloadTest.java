package net.locode.platform.file.utils;

import jakarta.servlet.ServletOutputStream;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;

class UploadDownloadUtilsDownloadTest {
    @ParameterizedTest
    @CsvSource({"bytes=0-0,a,bytes 0-0/6", "bytes=2-4,cde,bytes 2-4/6",
            "bytes=4-,ef,bytes 4-5/6", "bytes=-2,ef,bytes 4-5/6",
            "bytes=4-999,ef,bytes 4-5/6"})
    void servesValidSingleRanges(String range, String expected, String contentRange) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Range", range);
        MockHttpServletResponse response = respond(request, "\"current\"");

        Assertions.assertEquals(206, response.getStatus());
        Assertions.assertEquals(expected, response.getContentAsString());
        Assertions.assertEquals(contentRange, response.getHeader("Content-Range"));
    }

    @ParameterizedTest
    @CsvSource({"bytes=6-", "bytes=4-2", "bytes=-0", "bytes=-", "bytes=999999999999999999999-"})
    void rejectsUnsatisfiableRanges(String range) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Range", range);
        MockHttpServletResponse response = respond(request, "\"current\"");

        Assertions.assertEquals(416, response.getStatus());
        Assertions.assertEquals("bytes */6", response.getHeader("Content-Range"));
        Assertions.assertEquals(0, response.getContentAsByteArray().length);
    }

    @Test
    void changedIfRangeReturnsWholeCurrentRepresentation() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Range", "bytes=2-4");
        request.addHeader("If-Range", "\"old\"");

        MockHttpServletResponse response = respond(request, "\"current\"");

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals("abcdef", response.getContentAsString());
        Assertions.assertNull(response.getHeader("Content-Range"));
        Assertions.assertTrue(response.getHeader("Content-Disposition").contains("filename*=UTF-8''"));
    }

    @Test
    void unchangedIfRangeServesRequestedBytes() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Range", "bytes=0-0");
        request.addHeader("If-Range", "\"current\"");

        Assertions.assertEquals("a", respond(request, "\"current\"").getContentAsString());
    }

    @Test
    void matchingWeakIfNoneMatchReturnsNotModified() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("If-None-Match", "\"other\", W/\"current\"");
        MockHttpServletResponse response = new MockHttpServletResponse();
        UploadDownloadUtils.revalidate(response, "\"current\"");

        Assertions.assertTrue(UploadDownloadUtils.notModified(request, response, "\"current\""));
        Assertions.assertEquals(304, response.getStatus());
        Assertions.assertEquals("private, no-cache", response.getHeader("Cache-Control"));
    }

    @ParameterizedTest
    @ValueSource(longs = {0, -1})
    void unknownLengthStreamsCopyToEofIgnoringAvailableAndRangeAndCloseResources(long lengthHint)
            throws Exception {
        TrackingInputStream input = new TrackingInputStream("dynamic body");
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Range", "bytes=1-2");
        MockHttpServletResponse response = Mockito.spy(new MockHttpServletResponse());
        ServletOutputStream output = Mockito.spy(response.getOutputStream());
        Mockito.doReturn(output).when(response).getOutputStream();

        UploadDownloadUtils.downFileRange(request, response, input, lengthHint,
                "data.txt", null, null);

        Assertions.assertEquals("dynamic body", response.getContentAsString());
        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertNull(response.getHeader("Content-Length"));
        Assertions.assertNull(response.getHeader("Content-Range"));
        Assertions.assertEquals("none", response.getHeader("Accept-Ranges"));
        Assertions.assertTrue(input.closed);
        Mockito.verify(output, Mockito.atLeastOnce()).close();
    }

    @Test
    void storedEmptyFileHasExactZeroLengthAndDoesNotBecomeAnUnknownStream() throws Exception {
        TrackingInputStream input = new TrackingInputStream("must not be copied");
        MockHttpServletResponse response = new MockHttpServletResponse();

        UploadDownloadUtils.downloadStoredFile(new MockHttpServletRequest(), response,
                input, 0, "empty.txt", "inline", null);

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals("0", response.getHeader("Content-Length"));
        Assertions.assertEquals(0, response.getContentAsByteArray().length);
        Assertions.assertFalse(input.closed, "The stored-file caller owns its input stream");
    }

    @Test
    void rangeOnAnAccuratelyEmptyFileIsUnsatisfiable() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Range", "bytes=0-0");
        MockHttpServletResponse response = new MockHttpServletResponse();

        UploadDownloadUtils.downloadStoredFile(request, response, new ByteArrayInputStream(new byte[0]),
                0, "empty.txt", "inline", null);

        Assertions.assertEquals(416, response.getStatus());
        Assertions.assertEquals("bytes */0", response.getHeader("Content-Range"));
        Assertions.assertEquals("0", response.getHeader("Content-Length"));
        Assertions.assertEquals(0, response.getContentAsByteArray().length);
    }

    @Test
    void ownedKnownLengthInputClosesEvenWhenTheRangeIsUnsatisfiable() throws Exception {
        TrackingInputStream input = new TrackingInputStream("body");
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Range", "bytes=9-");
        MockHttpServletResponse response = new MockHttpServletResponse();

        UploadDownloadUtils.downFileRange(request, response, input, 4, "body.txt", null, null);

        Assertions.assertEquals(416, response.getStatus());
        Assertions.assertEquals("bytes */4", response.getHeader("Content-Range"));
        Assertions.assertTrue(input.closed);
    }

    @Test
    void ordinaryAttachmentUsesTheSameWriterWithoutOwningTheInput() throws Exception {
        TrackingInputStream input = new TrackingInputStream("attachment body");
        MockHttpServletResponse response = new MockHttpServletResponse();

        UploadDownloadUtils.downloadFile(input, "文件.xlsx", response);

        Assertions.assertEquals("attachment body", response.getContentAsString());
        Assertions.assertEquals("application/octet-stream", response.getContentType());
        Assertions.assertTrue(response.getHeader("Content-Disposition").startsWith("attachment;"));
        Assertions.assertTrue(response.getHeader("Content-Disposition").contains("filename*=UTF-8''"));
        Assertions.assertNull(response.getHeader("Content-Length"));
        Assertions.assertFalse(input.closed);
    }

    @Test
    void disconnectionDoesNotEscapeAndTheOwnedInputStillCloses() throws Exception {
        TrackingInputStream input = new TrackingInputStream("dynamic body");
        MockHttpServletResponse response = Mockito.spy(new MockHttpServletResponse());
        ServletOutputStream output = Mockito.mock(ServletOutputStream.class);
        Mockito.doReturn(output).when(response).getOutputStream();
        Mockito.doThrow(new SocketException("disconnected"))
                .when(output).write(Mockito.any(byte[].class), Mockito.anyInt(), Mockito.anyInt());

        Assertions.assertDoesNotThrow(() -> UploadDownloadUtils.downFileRange(
                new MockHttpServletRequest(), response, input, 0, "data.txt", null, null));

        Assertions.assertTrue(input.closed);
        Mockito.verify(output, Mockito.atLeastOnce()).close();
    }

    private static class TrackingInputStream extends ByteArrayInputStream {
        private boolean closed;

        private TrackingInputStream(String text) {
            super(text.getBytes(StandardCharsets.UTF_8));
        }

        @Override
        public int available() {
            return 0;
        }

        @Override
        public void close() throws IOException {
            closed = true;
            super.close();
        }
    }

    private MockHttpServletResponse respond(MockHttpServletRequest request, String tag) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        UploadDownloadUtils.revalidate(response, tag);
        UploadDownloadUtils.downloadStoredFile(request, response,
                new ByteArrayInputStream("abcdef".getBytes(StandardCharsets.UTF_8)),
                6, "文件.zip", null, null);
        return response;
    }
}
