package net.locode.platform.template.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.template.po.ApplicationTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("applicationTemplateDao")
public class ApplicationTemplateDao extends BaseDaoImpl<ApplicationTemplate, String> {
    public ApplicationTemplate findApplicationTemplate(String applicationId, boolean forUpdate) {
        return first(listObjectsBySql("select * from f_application_template where REL_APPLICATION_ID = ?"
                + (forUpdate ? " for update" : ""), new Object[]{applicationId}));
    }

    public ApplicationTemplate getTemplateForUpdate(String templateId) {
        return first(listObjectsBySql("select * from f_application_template where TEMPLATE_ID = ? for update",
                new Object[]{templateId}));
    }

    public List<ApplicationTemplate> listTemplates(boolean approvedOnly) {
        return listObjectsBySql("select * from f_application_template"
                + (approvedOnly ? " where TEMPLATE_STATUS = 'T'" : "")
                + " order by CREATE_TIME desc, TEMPLATE_ID", new Object[0]);
    }

    private static ApplicationTemplate first(List<ApplicationTemplate> rows) {
        return rows.isEmpty() ? null : rows.get(0);
    }
}
