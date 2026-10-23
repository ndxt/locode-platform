package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.utils.OntologyDocumentValues;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.ontology.po.OntologyDefine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** Definition APIs are design-time resources. Fail closed outside an authenticated request. */
@Service
public class OntologyAccess {
    @Autowired
    private ApplicationManager applicationManager;
    @Autowired
    private ModuleManager moduleManager;

    public String currentUser() {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes)) {
            throw denied();
        }
        return SessionDataUtils.assertGetSessionUserCode(attributes.getRequest());
    }

    public ApplicationInfo requireModule(String applicationId, String moduleId) {
        return requireModule(applicationId, moduleId, false);
    }

    public ApplicationInfo requireModule(String applicationId, String moduleId, boolean write) {
        String user = currentUser();
        ApplicationInfo app = applicationManager.getApplicationInfoById(applicationId);
        ModuleInfo module = moduleManager.getModuleById(moduleId);
        if (app == null || module == null || !StringUtils.equals(applicationId, module.getApplicationId())) {
            throw denied();
        }
        if (write) {
            SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), applicationId, user);
        } else {
            SecurityMetadata.assertTenantUser(app.getTopUnit(), user);
            var applications = SecurityMetadata.getUserAppsByTopUnit(app.getTopUnit(), user);
            if (!SecurityMetadata.isTenantAdmin(app.getTopUnit(), user)
                    && !SecurityMetadata.isApplicationDeveloper(app.getTopUnit(), applicationId, user)
                    && (applications == null || !applications.contains(applicationId))) {
                throw denied();
            }
        }
        return app;
    }

    public void requireDefinition(OntologyDefine define) {
        if (define == null) {
            throw denied();
        }
        ApplicationInfo app = requireModule(define.getApplicationId(), define.getModuleId());
        if (!StringUtils.equals(app.getTopUnit(), define.getTopUnit())) {
            throw denied();
        }
    }

    public void requireScope(JSONObject definition, ApplicationInfo app, String moduleId) {
        JSONObject scope = OntologyDocumentValues.object(definition, "scope");
        if (scope == null || !StringUtils.equals(app.getTopUnit(), OntologyDocumentValues.text(scope, "topUnit"))
                || !StringUtils.equals(app.getApplicationId(), OntologyDocumentValues.text(scope, "applicationId"))
                || !StringUtils.equals(moduleId, OntologyDocumentValues.text(scope, "moduleId"))) {
            throw denied();
        }
    }

    public static ObjectException denied() {
        return new ObjectException(ResponseData.ERROR_FORBIDDEN, "无权访问本体资源");
    }
}
