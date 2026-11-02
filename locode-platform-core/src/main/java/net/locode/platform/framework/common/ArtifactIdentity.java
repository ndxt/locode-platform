package net.locode.platform.framework.common;

import com.centit.support.common.ObjectException;

/** Native artifact storage capacity; identity allocation belongs to each creation path. */
public final class ArtifactIdentity {
    public static final int MAX_LENGTH = 32;

    private ArtifactIdentity() {
    }

    public static String normalize(String id) {
        String normalized = id == null ? null : id.trim();
        if (normalized != null && normalized.length() > MAX_LENGTH) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.artifact.id_length", MAX_LENGTH));
        }
        return normalized;
    }
}
