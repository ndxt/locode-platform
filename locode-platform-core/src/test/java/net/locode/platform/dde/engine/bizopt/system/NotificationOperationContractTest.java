package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONObject;
import jakarta.persistence.Column;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.foundation.po.SystemNotice;
import net.locode.platform.foundation.service.SystemNoticeManager;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.NotificationCenter;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class NotificationOperationContractTest {
    @Test
    void pendingInnerNoticeRetainsChannelRecipientAndBusinessReference() throws Exception {
        NotificationOperation operation = new NotificationOperation();
        NotificationCenter center = Mockito.mock(NotificationCenter.class);
        SystemNoticeManager manager = Mockito.mock(SystemNoticeManager.class);
        ReflectionTestUtils.setField(operation, "notificationCenter", center);
        ReflectionTestUtils.setField(operation, "systemNoticeManager", manager);
        DataOptContext context = Mockito.mock(DataOptContext.class);
        OptApiInfo api = new OptApiInfo();
        api.setApplicationId("app"); api.setOptApiId("approval"); api.setModuleId("module");
        Mockito.when(context.getOptApiInfo()).thenReturn(api);
        Mockito.when(context.fetchTopUnit()).thenReturn("tenant");
        Mockito.when(context.getCurrentUserCode()).thenReturn("reviewer");
        OptNode node = new OptNode(JSONObject.of("id", "notice", "type", "notice", "callParams",
            JSONObject.of("sendType", "inner", "userType", "system", "receivers", "applicant",
                "subject", "Approved", "content", "The request is approved", "optTag", "request-1")));

        Assertions.assertEquals(ResponseData.RESULT_OK, operation.runOpt(new BizModel(), node, context).getCode());
        ArgumentCaptor<SystemNotice> saved = ArgumentCaptor.forClass(SystemNotice.class);
        Mockito.verify(manager).saveSystemNotice(saved.capture());
        Assertions.assertEquals("inner", saved.getValue().getSendType());
        Assertions.assertEquals("applicant", saved.getValue().getUserCode());
        Assertions.assertEquals("reviewer", saved.getValue().getCreator());
        Assertions.assertEquals("request-1", saved.getValue().getRelOptTag());
        Assertions.assertEquals("app", saved.getValue().getApplicationId());
        Assertions.assertEquals(SystemNotice.NOTICE_STATUS_UNSENT, saved.getValue().getNoticeStatus());
        Mockito.verify(center, Mockito.never()).sendMessageAppointedType(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
    }

    @Test
    void businessReferenceUsesTheExistingPlatformColumn() throws Exception {
        Assertions.assertEquals("opt_tag", SystemNotice.class.getDeclaredField("relOptTag").getAnnotation(Column.class).name());
    }
}
