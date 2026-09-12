package net.locode.platform.application.service;

import net.locode.platform.application.po.ApplicationDocument;

/** Optional domain hook for generic document API writes; locked domain writes use their own manager. */
public interface ApplicationDocumentWriteGuard {
    boolean supports(String docType);
    String beforeWrite(ApplicationDocument current, String content, String userCode);
    void beforeDelete(ApplicationDocument current);
    default void beforeRestore(ApplicationDocument current) { beforeDelete(current); }
}
