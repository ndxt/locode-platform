package net.locode.platform.file.utils;

import jakarta.servlet.http.HttpServletRequest;

import java.util.Locale;

public abstract class ServletUtils {

    private static final String POST_METHOD = "POST";

    public static final String MULTIPART = "multipart/";

    public static boolean isMultipartContent(
            HttpServletRequest request) {
        if (!POST_METHOD.equalsIgnoreCase(request.getMethod())) {
            return false;
        }
        String contentType = request.getContentType();
        if (contentType == null) {
            return false;
        }
        if (contentType.toLowerCase(Locale.ENGLISH).startsWith(MULTIPART)) {
            return true;
        }
        return false;
    }
}
