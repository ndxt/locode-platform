package net.locode.platform.dde.controller;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.service.impl.OptApiInfoCache;
import net.locode.platform.dde.utils.ConstantValue;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.List;

class RecycledApiExecutionTest {
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void recycledPublishedAndDraftApisCannotExecute(boolean draft) {
        DoApiController controller = new DoApiController() {};
        controller.optApiInfoManager = Mockito.mock(OptApiInfoManager.class);
        controller.optApiInfoCache = Mockito.mock(OptApiInfoCache.class);
        controller.runOptApi = Mockito.mock(RunOptApi.class);
        OptApiDraft apiDraft = new OptApiDraft();
        apiDraft.setDeleted(true);
        apiDraft.setTaskType(ConstantValue.TASK_TYPE_GET);
        OptApiInfo api = new OptApiInfo();
        api.setDeleted(true);
        api.setTaskType(ConstantValue.TASK_TYPE_GET);
        Mockito.when(controller.optApiInfoManager.getOptApiDraft("api")).thenReturn(apiDraft);
        Mockito.when(controller.optApiInfoCache.get("api")).thenReturn(api);
        ObjectException error = Assertions.assertThrows(ObjectException.class, () -> controller.returnObject("api",
            draft ? ConstantValue.RUN_TYPE_DEBUG : ConstantValue.RUN_TYPE_NORMAL,
            ConstantValue.TASK_TYPE_GET, List.of(), new MockHttpServletRequest(), new MockHttpServletResponse()));
        Assertions.assertTrue(error.getMessage().contains("回收站"));
        Mockito.verifyNoInteractions(controller.runOptApi);
    }
}
