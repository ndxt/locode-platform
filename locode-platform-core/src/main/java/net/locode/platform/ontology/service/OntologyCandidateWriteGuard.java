package net.locode.platform.ontology.service;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentWriteGuard;
import net.locode.platform.ontology.service.impl.OntologyCandidateManagerImpl;
import org.springframework.stereotype.Component;

/** Generic document writes cannot forge candidate review history or bypass revision checks. */
@Component
public class OntologyCandidateWriteGuard implements ApplicationDocumentWriteGuard {
    @Override public boolean supports(String type) { return OntologyCandidateManagerImpl.DOC_TYPE.equals(type); }
    @Override public String beforeWrite(ApplicationDocument current, String content, String userCode) {
        throw new ObjectException(409, "请使用本体候选接口保存内容或评审结果");
    }
    @Override public void beforeDelete(ApplicationDocument current) {
        throw new ObjectException(409, "候选历史需保留，请通过评审接口标记拒绝或延后");
    }
}
