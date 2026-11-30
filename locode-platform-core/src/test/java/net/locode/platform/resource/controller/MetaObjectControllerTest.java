package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaObjectService;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

class MetaObjectControllerTest {
    private final MetaObjectController controller = new MetaObjectController();
    private final MetaObjectService objects = Mockito.mock(MetaObjectService.class);
    private final ApplicationResourcesManager resources = Mockito.mock(ApplicationResourcesManager.class);
    private final MockHttpServletRequest request = new MockHttpServletRequest();

    @BeforeEach
    void setUp() {
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        ReflectionTestUtils.setField(controller, "metaDataCache", cache);
        ReflectionTestUtils.setField(controller, "metaObjectService", objects);
        ReflectionTestUtils.setField(controller, "applicationResourcesManager", resources);
        MetaTable table = new MetaTable();
        table.setServiceId("db");
        DataService service = new DataService();
        service.setServiceId("db");
        service.setTopUnit("resource-tenant");
        Mockito.when(cache.getTableInfo("table")).thenReturn(table);
        Mockito.when(cache.getDataService("db")).thenReturn(service);

        LoginInfo login = new LoginInfo();
        login.setTopUnit("login-tenant");
        UserInfo user = new UserInfo();
        user.setUserCode("developer");
        request.getSession().setAttribute("userInfo", user);
        request.getSession().setAttribute("loginInfo", login);
    }

    @Test
    void columnDictionaryUsesAuthorizedDataServiceTenant() {
        controller.getColumnRefDictionary("table", "status", request);

        Mockito.verify(resources).assertDataServicePower("db", "developer");
        Mockito.verify(objects).fetchColumnRefData(Mockito.eq("table"), Mockito.eq("status"),
            Mockito.eq("resource-tenant"), Mockito.anyString());
    }

    @Test
    void fixedPointValuesSurviveListDetailAndCreateResponses() {
        PageDesc page = new PageDesc();
        JSONObject first = new JSONObject();
        first.put("amount", new BigDecimal("9999999999999999.98"));
        first.put("unitPrice", new BigDecimal("1.20"));
        first.put("optional", null);
        first.put("approximation", 2.5d);
        first.put("count", 2);
        JSONObject second = new JSONObject(first);
        second.put("amount", new BigDecimal("9999999999999999.99"));
        Mockito.when(objects.pageQueryObjects(Mockito.eq("table"), Mockito.anyMap(), Mockito.eq(page)))
            .thenReturn(new JSONArray(List.of(first, second)));
        Mockito.when(objects.getObjectById(Mockito.eq("table"), Mockito.anyMap())).thenReturn(second);

        JSONArray list = new JSONArray(controller.listObjects("table", page, null, request).getObjList());
        Assertions.assertEquals("9999999999999999.98", list.getJSONObject(0).get("amount"));
        Assertions.assertEquals("9999999999999999.99", list.getJSONObject(1).get("amount"));
        Map<String, Object> detail = controller.getObject("table", request);
        Assertions.assertEquals(list.getJSONObject(1), detail);
        Assertions.assertEquals("1.20", detail.get("unitPrice"));
        Assertions.assertNull(detail.get("optional"));
        Assertions.assertEquals(2.5d, detail.get("approximation"));
        Assertions.assertEquals(2, detail.get("count"));
        Assertions.assertEquals(detail, controller.saveObject("table", second, request));
        Assertions.assertInstanceOf(BigDecimal.class, second.get("amount"));

        Mockito.when(objects.getObjectById(Mockito.eq("table"), Mockito.anyMap())).thenReturn(null);
        Assertions.assertNull(controller.getObject("table", request));
    }
}
