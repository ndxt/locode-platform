package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Objects;

/** 调用方先持有项目写锁；草稿绑定允许尚未发布，真实 ID 与项目归属必须有效。 */
@Component
public class ApplicationRuntimePageValidator {
    @Autowired private PageDraftDao pageDraftDao;
    @Autowired private PageDefineDao pageDefineDao;

    public void validate(String applicationId, JSONObject setup) {
        ApplicationConfigurationFields.validateRuntimePatch(setup);
        for (Map.Entry<String, String> binding : ApplicationConfigurationFields.platformPageBindings(setup).entrySet()) {
            PageDraft draft = pageDraftDao.getObjectById(binding.getValue());
            PageDefine formal = draft == null ? pageDefineDao.getObjectById(binding.getValue()) : null;
            boolean valid = draft != null ? Objects.equals(applicationId, draft.getApplicationId()) && !Boolean.TRUE.equals(draft.isDeleted())
                    : formal != null && Objects.equals(applicationId, formal.getApplicationId()) && !Boolean.TRUE.equals(formal.isDeleted());
            if (!valid) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.application_config.page_binding_invalid", binding.getKey(), binding.getValue()));
        }
    }

    public static void assertNotBound(JSONObject setup, String pageId) {
        for (Map.Entry<String, String> binding : ApplicationConfigurationFields.platformPageBindings(setup).entrySet()) {
            if (Objects.equals(pageId, binding.getValue())) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.application_config.page_bound", binding.getKey(), pageId));
        }
    }
}
