package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentWriteGuard;
import net.locode.platform.ontology.utils.OntologyDocumentValues;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/** Preserve revision/auth semantics when ontology drafts are edited through the generic document API. */
@Component
public class OntologyDocumentWriteGuard implements ApplicationDocumentWriteGuard {
    @Autowired private OntologyAccess access;
    @Autowired private OntologyDocumentStore documents;

    @Override public boolean supports(String type) { return ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(type); }

    @Override public String beforeWrite(ApplicationDocument current, String content, String userCode) {
        JSONObject definition = JSONObject.parseObject(content);
        if (definition == null) throw new ObjectException(400, "本体文档不能为空");
        if (StringUtils.isBlank(current.getModuleId()) && OntologyDocumentValues.object(definition, "scope") != null)
            current.setModuleId(OntologyDocumentValues.object(definition, "scope").getString("moduleId"));
        var app = access.requireModule(current.getApplicationId(), current.getModuleId(), true);
        if (!StringUtils.equals(userCode, access.currentUser())) { throw OntologyAccess.denied(); }
        if (StringUtils.isBlank(definition.getString(OntologyDocumentStore.GROUP_KEY))) { access.requireScope(definition, app, current.getModuleId()); }
        JSONObject previous = StringUtils.isBlank(current.getDocContent()) ? null : JSONObject.parseObject(current.getDocContent());
        String group = StringUtils.defaultString(definition.getString(OntologyDocumentStore.GROUP_KEY));
        if (previous != null && !group.equals(StringUtils.defaultString(previous.getString(OntologyDocumentStore.GROUP_KEY))))
            throw new ObjectException(409, "不能通过文件保存改变模型分组身份");
        ApplicationDocument existing = documents.find(current.getApplicationId(), current.getModuleId(), current.getDocType(), group);
        if (existing != null && !existing.getDocId().equals(current.getDocId()))
            throw new ObjectException(409, "该作用域已有模型，请打开已有模型或选择其他模块");
        definition.put(OntologyDocumentStore.GROUP_KEY, group);
        JSONObject previousVersion = previous == null ? null : OntologyDocumentValues.object(previous, "version");
        long revision = previousVersion == null ? 0 : previousVersion.getLongValue("number");
        JSONObject version = OntologyDocumentValues.object(definition, "version");
        if (version != null && version.containsKey("baseVersion") && version.getLongValue("baseVersion") != revision) {
            throw new ObjectException(409, "ONT-VER-301 请使用当前文档修订号作为 baseVersion");
        }
        if (version == null) { version = new JSONObject(); definition.put("version", version); }
        version.put("baseVersion", revision);
        version.put("number", revision + 1); version.put("state", "draft");
        definition.remove(net.locode.platform.ontology.utils.OntologyDesignReview.FIELD);
        return definition.toJSONString();
    }

    @Override public void beforeRestore(ApplicationDocument current) {
        beforeDelete(current);
        ApplicationDocument existing = documents.find(current.getApplicationId(), current.getModuleId(),
            current.getDocType(), documents.key(current));
        if (existing != null && !existing.getDocId().equals(current.getDocId()))
            throw new ObjectException(409, "该作用域已有模型，不能恢复重复的模型分组");
    }

    @Override public void beforeDelete(ApplicationDocument current) {
        access.requireModule(current.getApplicationId(), current.getModuleId(), true);
    }
}
