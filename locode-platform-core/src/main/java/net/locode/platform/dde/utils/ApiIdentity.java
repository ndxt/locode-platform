package net.locode.platform.dde.utils;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;

/** Identity capacity shared by API drafts, published APIs and their native references. */
public final class ApiIdentity {
    public static final int MAX_LENGTH = 32;

    private ApiIdentity() {
    }

    public static void requireValid(String id) {
        if (id == null || id.isEmpty() || id.length() > MAX_LENGTH || !id.equals(id.trim())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.614.api_id_invalid", MAX_LENGTH));
        }
    }
}
