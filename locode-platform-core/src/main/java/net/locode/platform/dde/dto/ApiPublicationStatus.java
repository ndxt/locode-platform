package net.locode.platform.dde.dto;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

/** Application-scoped metadata; API definitions and credentials are never returned here. */
public record ApiPublicationStatus(
        String optApiId, String optName, String status, boolean hasPublishedVersion,
        String draftDigest, String publishedDigest, Date publishTime,
        String contentRevision, String message) implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;
}
