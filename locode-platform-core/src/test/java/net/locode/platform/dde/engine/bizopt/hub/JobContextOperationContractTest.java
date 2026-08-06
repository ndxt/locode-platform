package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.ResourceBundleMessageSource;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class JobContextOperationContractTest {

    @Test
    void rejectsOrdinaryApiAndUnknownActionOrKey() throws Exception {
        JobRunManager manager = mock(JobRunManager.class);
        JobContextOperation operation = new JobContextOperation(manager, messageSource());

        ResponseData ordinary = operation.runOpt(new BizModel(), node("get", "runId", null), context());
        assertNotEquals(ResponseData.RESULT_OK, ordinary.getCode());

        DataOptContext jobContext = context();
        jobContext.setStackData(ConstantValue.JOB_RUN_ID_TAG, "run-1");
        assertNotEquals(ResponseData.RESULT_OK,
            operation.runOpt(new BizModel(), node("delete", "runId", null), jobContext).getCode());
        assertNotEquals(ResponseData.RESULT_OK,
            operation.runOpt(new BizModel(), node("get", "unknown", null), jobContext).getCode());
    }

    @Test
    void setRequiresValueAndUsesStringifiedCasPatch() throws Exception {
        JobRunManager manager = mock(JobRunManager.class);
        when(manager.getProgress("run-1")).thenReturn(new JSONObject());
        JobContextOperation operation = new JobContextOperation(manager, messageSource());
        DataOptContext context = context();
        context.setStackData(ConstantValue.JOB_RUN_ID_TAG, "run-1");

        ResponseData missing = operation.runOpt(new BizModel(), node("set", "watermark", null), context);
        assertNotEquals(ResponseData.RESULT_OK, missing.getCode());

        ResponseData valid = operation.runOpt(new BizModel(), node("set", "variables.batch", "2026-08-06"), context);
        assertEquals(ResponseData.RESULT_OK, valid.getCode());
        verify(manager).updateProgressValue("run-1", "variables.batch", "2026-08-06");

        ResponseData readonly = operation.runOpt(new BizModel(), node("set", "runId", "other"), context);
        assertNotEquals(ResponseData.RESULT_OK, readonly.getCode());
        verify(manager, never()).updateProgressValue("run-1", "runId", "other");
    }

    private static DataOptContext context() {
        return new DataOptContext(Locale.CHINA);
    }

    private static OptNode node(String action, String key, String value) {
        JSONObject callParams = new JSONObject();
        callParams.put("action", action);
        callParams.put("key", key);
        if (value != null) {
            callParams.put("value", value);
        }
        JSONObject node = new JSONObject();
        node.put("id", "job-context-node");
        node.put("type", "jobContext");
        node.put("name", "作业上下文");
        node.put("callParams", callParams);
        return new OptNode(node);
    }

    private static ResourceBundleMessageSource messageSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/dde");
        source.setDefaultEncoding("UTF-8");
        source.setUseCodeAsDefaultMessage(true);
        return source;
    }
}
