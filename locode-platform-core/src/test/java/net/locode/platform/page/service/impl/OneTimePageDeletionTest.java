package net.locode.platform.page.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.controller.OneTimePageController;
import net.locode.platform.page.dao.OneTimePageDao;
import net.locode.platform.page.po.OneTimePage;
import net.locode.platform.page.service.OneTimePageManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.h2.jdbcx.JdbcDataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

class OneTimePageDeletionTest {
    @Test
    void actualSqlCannotDeleteAnotherCreatorsPage() {
        JdbcDataSource source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + java.util.UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        JdbcTemplate jdbc = new JdbcTemplate(source);
        jdbc.execute("CREATE TABLE F_ONE_TIME_PAGE (PAGE_ID VARCHAR PRIMARY KEY, CREATOR VARCHAR)");
        jdbc.update("INSERT INTO F_ONE_TIME_PAGE VALUES ('a', 'A'), ('b', 'B')");
        OneTimePageDao actualDao = new OneTimePageDao();
        actualDao.setDataSource(source);
        Assertions.assertEquals(0, actualDao.deleteByCreator("b", "A"));
        Assertions.assertEquals(0, actualDao.deleteByCreator("a' OR '1'='1", "A"));
        Assertions.assertEquals(1, actualDao.deleteByCreator("a", "A"));
        Assertions.assertEquals(0, actualDao.deleteByCreator("a", "A"));
        Assertions.assertEquals("B", jdbc.queryForObject("SELECT CREATOR FROM F_ONE_TIME_PAGE", String.class));
    }

    private final OneTimePageDao dao = Mockito.mock(OneTimePageDao.class);
    private final OneTimePageManagerImpl manager = new OneTimePageManagerImpl();

    OneTimePageDeletionTest() {
        ReflectionTestUtils.setField(manager, "oneTimePageDao", dao);
        OneTimePage page = new OneTimePage();
        page.setPageId("page");
        page.setCreator("owner");
        page.setIsAccept(true);
        Mockito.when(dao.getObjectById("page")).thenReturn(page);
        Mockito.when(dao.deleteByCreator("page", "owner")).thenReturn(1);
    }

    @Test
    void creatorCanDeleteEvenAcceptedPage() {
        manager.deleteOneTimePage("page", "owner");
        Mockito.verify(dao).deleteByCreator("page", "owner");
        Mockito.verifyNoMoreInteractions(Mockito.ignoreStubs(dao));
    }

    @Test
    void otherUserAndAnonymousCannotDelete() {
        for (String user : new String[]{"other", "", " ", null}) {
            Assertions.assertThrows(ObjectException.class,
                () -> manager.deleteOneTimePage("page", user));
        }
        Mockito.verify(dao, Mockito.never()).deleteByCreator(Mockito.any(), Mockito.any());
    }

    @Test
    void missingPageCannotDeleteAnything() {
        Assertions.assertThrows(ObjectException.class,
            () -> manager.deleteOneTimePage("missing", "owner"));
        Mockito.verify(dao, Mockito.never()).deleteByCreator(Mockito.any(), Mockito.any());
    }

    @Test
    void lostOwnershipOrConcurrentDeletionDoesNotReportSuccess() {
        Mockito.when(dao.deleteByCreator("page", "owner")).thenReturn(0);
        Assertions.assertThrows(ObjectException.class,
            () -> manager.deleteOneTimePage("page", "owner"));
    }

    @Test
    void controllerUsesSessionIdentityInsteadOfRequestCreator() throws Exception {
        OneTimePageController controller = new OneTimePageController();
        OneTimePageManager service = Mockito.mock(OneTimePageManager.class);
        ReflectionTestUtils.setField(controller, "oneTimePageManager", service);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setParameter("creator", "owner");
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUserCode(request)).thenReturn("other");
            controller.deleteOneTimePage("page", request);
            Mockito.verify(service).deleteOneTimePage("page", "other");
        }
        Assertions.assertNotNull(OneTimePageController.class.getMethod("deleteOneTimePage",
            String.class, jakarta.servlet.http.HttpServletRequest.class).getAnnotation(CertificateFilter.class));
    }
}
