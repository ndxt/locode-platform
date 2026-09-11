package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentWriteGuard;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.apache.commons.lang3.StringUtils;

/** Preserve revision/auth semantics when ontology drafts are edited through the generic document API. */
@Component
public class OntologyDocumentWriteGuard implements ApplicationDocumentWriteGuard {
    @Autowired private OntologyAccess access;

    @Override public boolean supports(String type) { return ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(type); }

    @Override public String beforeWrite(ApplicationDocument current, String content, String userCode) {
        var app = access.requireModule(current.getApplicationId(), current.getModuleId(), true);
        if (!StringUtils.equals(userCode, access.currentUser())) { throw OntologyAccess.denied(); }
        JSONObject definition = JSONObject.parseObject(content);
        if (definition == null) { throw new ObjectException(400, "本体文档不能为空"); }
        if (StringUtils.isBlank(current.getDocName())) { access.requireScope(definition, app, current.getModuleId()); }
        JSONObject previous = StringUtils.isBlank(current.getDocContent()) ? null : JSONObject.parseObject(current.getDocContent());
        JSONObject previousVersion = previous == null ? null : previous.getJSONObject("version");
        long revision = previousVersion == null ? 0 : previousVersion.getLongValue("number");
        JSONObject version = definition.getJSONObject("version");
        if (version == null || !version.containsKey("baseVersion") || version.getLongValue("baseVersion") != revision) {
            throw new ObjectException(409, "ONT-VER-301 请使用当前文档修订号作为 baseVersion");
        }
        version.put("number", revision + 1); version.put("state", "draft");
        definition.remove("x-publish-review");
        definition.remove(net.locode.platform.ontology.utils.OntologyDesignReview.FIELD);
        return definition.toJSONString();
    }

    @Override public void beforeDelete(ApplicationDocument current) {
        access.requireModule(current.getApplicationId(), current.getModuleId(), true);
    }
}
