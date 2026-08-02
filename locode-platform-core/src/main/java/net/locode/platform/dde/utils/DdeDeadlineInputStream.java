package net.locode.platform.dde.utils;

import net.locode.platform.dde.model.DataOptContext;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;

/** 本地/远程文件流的协作式 deadline 包装；底层阻塞 read 无法被 Java 强杀。 */
public final class DdeDeadlineInputStream extends FilterInputStream {
    private final DataOptContext context;

    public DdeDeadlineInputStream(InputStream inputStream, DataOptContext context) {
        super(inputStream);
        this.context = context;
    }

    @Override
    public int read() throws IOException {
        check();
        int value = super.read();
        check();
        return value;
    }

    @Override
    public int read(byte[] bytes, int offset, int length) throws IOException {
        check();
        int count = super.read(bytes, offset, length);
        check();
        return count;
    }

    @Override
    public long skip(long count) throws IOException {
        check();
        long skipped = super.skip(count);
        check();
        return skipped;
    }

    private void check() throws IOException {
        try {
            context.checkExecutionAllowed();
        } catch (RuntimeException exception) {
            throw new IOException("DDE 文件流 deadline/cancellation", exception);
        }
    }
}
