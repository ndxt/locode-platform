package net.locode.platform.application.dto;

import java.io.Serializable;
import java.util.List;

/** Read-only inspection result; it is neither an operation receipt nor an executable import plan. */
public record ArchivePreflightReport(boolean valid, String packageScope, String snapshotType, String contentDigest,
                                     int fileCount, int objectCount, long totalFileBytes,
                                     List<Diagnostic> diagnostics) implements Serializable {
    private static final long serialVersionUID = 1L;

    public ArchivePreflightReport { diagnostics = List.copyOf(diagnostics); }

    public record Diagnostic(String code, String severity, String message) implements Serializable {
        private static final long serialVersionUID = 1L;
    }
}
