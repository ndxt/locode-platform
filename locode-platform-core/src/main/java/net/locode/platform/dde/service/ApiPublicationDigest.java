package net.locode.platform.dde.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PublicationDigest;

/** Compare only the configuration copied by publication, excluding execution/system timestamps. */
public final class ApiPublicationDigest {
    private ApiPublicationDigest() {}

    public static String digest(OptApiDraft draft) {
        OptApiInfo copy = new OptApiInfo();
        copy.copyFrom(draft);
        return digest(copy);
    }

    public static String digest(OptApiInfo api) {
        JSONObject content = new JSONObject();
        content.put("optName", api.getOptName());
        content.put("applicationId", api.getApplicationId());
        content.put("moduleId", api.getModuleId());
        content.put("optDesc", api.getOptDesc());
        content.put("routeUrl", api.getRouteUrl());
        content.put("optOrder", api.getOptOrder());
        content.put("dataOptDescJson", api.getDataOptDescJson());
        content.put("extProps", api.getExtProps());
        content.put("schemaProps", api.getSchemaProps());
        content.put("taskType", api.getTaskType());
        content.put("taskCron", api.getTaskCron());
        content.put("asyncRun", api.isAsyncRun());
        content.put("optStatus", api.getOptStatus());
        content.put("exitWhenError", api.getExitWhenError());
        content.put("bufferFreshPeriod", api.getBufferFreshPeriod());
        content.put("bufferFreshPeriodType", api.getBufferFreshPeriodType());
        content.put("logLevel", api.getLogLevel());
        content.put("requestBodyType", api.getRequestBodyType());
        content.put("fallBackLevel", api.getFallBackLevel());
        content.put("apiTag", api.getApiTag());
        content.put("fakeData", api.getFakeData());
        return PublicationDigest.digest(content);
    }

    public static void validate(OptApiDraft draft) {
        if (draft.getDataOptDescJson() == null || draft.getDataOptDescJson().isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.api.publication_empty_definition"));
        }
    }

    public static boolean hasDefinition(OptApiInfo api) {
        return api != null && !Boolean.TRUE.equals(api.isDeleted())
                && api.getDataOptDescJson() != null && !api.getDataOptDescJson().isEmpty();
    }
}
