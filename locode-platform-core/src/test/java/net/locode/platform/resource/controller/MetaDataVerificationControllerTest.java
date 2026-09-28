package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONObject;

import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.system.po.UserInfo;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

class MetaDataVerificationControllerTest {
    @Test
    void checksResourcePermissionBeforeReadingPhysicalStructure() {
        MetaDataController controller = new MetaDataController();
        ApplicationResourcesManager resources = Mockito.mock(ApplicationResourcesManager.class);
        MetaDataManager manager = Mockito.mock(MetaDataManager.class);
        ReflectionTestUtils.setField(controller, "applicationResourcesManager", resources);
        ReflectionTestUtils.setField(controller, "metaDataManager", manager);
        MockHttpServletRequest request = new MockHttpServletRequest();
        UserInfo user = new UserInfo();
        user.setUserCode("reader");
        request.getSession().setAttribute("userInfo", user);
        JSONObject expected = JSONObject.of("source", "jdbc-verification");
        Mockito.when(manager.verifyRealTable("db", "EXAMPLE")).thenReturn(expected);
        Assertions.assertSame(expected, controller.verifyDatabaseTable("db", "EXAMPLE", request));
        var order = Mockito.inOrder(resources, manager);
        order.verify(resources).assertDataServicePower("db", "reader");
        order.verify(manager).verifyRealTable("db", "EXAMPLE");
        Mockito.reset(manager);
        Mockito.doThrow(new IllegalStateException("denied")).when(resources)
                .assertDataServicePower("db", "reader");
        Assertions.assertThrows(IllegalStateException.class,
                () -> controller.verifyDatabaseTable("db", "EXAMPLE", request));
        Mockito.verifyNoInteractions(manager);
    }

    @Test
    void unauthenticatedRequestCannotReachDatabase() {
        MetaDataController controller = new MetaDataController();
        MetaDataManager manager = Mockito.mock(MetaDataManager.class);
        ReflectionTestUtils.setField(controller, "metaDataManager", manager);
        Assertions.assertThrows(RuntimeException.class, () -> controller.verifyDatabaseTable(
                "db", "EXAMPLE", new MockHttpServletRequest()));
        Mockito.verifyNoInteractions(manager);
    }
}
