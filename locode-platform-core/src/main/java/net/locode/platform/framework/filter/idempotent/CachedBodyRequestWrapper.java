package net.locode.platform.framework.filter.idempotent;

import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * 缓存请求体的 HttpServletRequestWrapper
 * 在构造时主动读取 InputStream 并缓存到 byte[]，支持重复读取。
 * 设置最大缓存 256KB，超出部分截断（仅用于 hash 计算，不影响下游读取完整 body）。
 */
public class CachedBodyRequestWrapper extends HttpServletRequestWrapper {

    private static final int MAX_CACHE_SIZE = 256 * 1024; // 256KB

    private final byte[] cachedBody;

    public CachedBodyRequestWrapper(HttpServletRequest request) throws IOException {
        super(request);
        byte[] body = request.getInputStream().readAllBytes();
        if (body.length > MAX_CACHE_SIZE) {
            byte[] truncated = new byte[MAX_CACHE_SIZE];
            System.arraycopy(body, 0, truncated, 0, MAX_CACHE_SIZE);
            this.cachedBody = truncated;
        } else {
            this.cachedBody = body;
        }
    }

    /**
     * 获取缓存的请求体（可能被截断到 256KB）
     */
    public byte[] getCachedBody() {
        return cachedBody;
    }

    @Override
    public ServletInputStream getInputStream() {
        ByteArrayInputStream bais = new ByteArrayInputStream(cachedBody);
        return new ServletInputStream() {
            @Override
            public boolean isFinished() {
                return bais.available() == 0;
            }

            @Override
            public boolean isReady() {
                return true;
            }

            @Override
            public void setReadListener(ReadListener readListener) {
                // no-op
            }

            @Override
            public int read() {
                return bais.read();
            }
        };
    }

    @Override
    public BufferedReader getReader() {
        return new BufferedReader(new InputStreamReader(getInputStream(), StandardCharsets.UTF_8));
    }
}
