package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.service.ResourceIdentityManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.aop.support.AopUtils;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import javax.sql.DataSource;
import java.util.UUID;

class WorkspaceDocumentDependencyStartupTest {
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void actualDocumentResolverAndIdentityBeansStartWithCircularReferencesDisabledAndKeepScopeChecks(boolean resolverFirst) {
        SingleConnectionDataSource source = new SingleConnectionDataSource("jdbc:h2:mem:document_startup_" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            JdbcTemplate jdbc = new JdbcTemplate(source);
            ProjectWriteGateManagerH2Test.schema(jdbc, ApplicationDocument.class);
            ProjectWriteGateManagerH2Test.schema(jdbc, ModuleInfo.class);
            jdbc.update("insert into F_MODULE_INFO (MODULE_ID,APPLICATION_ID) values ('current-module','app'),('foreign-module','another-app')");
            jdbc.execute("create table F_OPT_API_DRAFT (OPT_API_ID varchar,APPLICATION_ID varchar)");
            jdbc.update("insert into F_OPT_API_DRAFT (OPT_API_ID,APPLICATION_ID) values ('native-api','app')");
            ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(source);
            ApplicationDocumentDao documentDao = new ApplicationDocumentDao(); documentDao.setDataSource(source);
            context.getDefaultListableBeanFactory().setAllowCircularReferences(false);
            context.registerBean(DataSource.class, () -> source);
            context.registerBean(ApplicationInfoDao.class, () -> applications);
            context.registerBean(ApplicationDocumentDao.class, () -> documentDao);
            context.registerBean(ProjectWriteGateManager.class, () -> Mockito.mock(ProjectWriteGateManager.class));
            context.register(TransactionConfiguration.class);
            if (resolverFirst) {
                context.register(ProjectWriteTargetResolver.class, ResourceIdentityManager.class, ApplicationDocumentManagerImpl.class);
            } else {
                context.register(ApplicationDocumentManagerImpl.class, ProjectWriteTargetResolver.class, ResourceIdentityManager.class);
            }
            context.refresh();

            ApplicationDocumentManager documents = context.getBean(ApplicationDocumentManager.class);
            ProjectWriteTargetResolver resolver = context.getBean(ProjectWriteTargetResolver.class);
            ResourceIdentityManager identities = context.getBean(ResourceIdentityManager.class);
            Assertions.assertTrue(AopUtils.isAopProxy(documents));
            Assertions.assertTrue(AopUtils.isAopProxy(resolver));
            ApplicationDocument draft = draft("current-module");
            Assertions.assertEquals("current-module", documents.saveWorkspaceDocument(draft, "author").getModuleId());
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where DOC_ID=?", Integer.class, draft.getDocId()));
            for (String module : new String[]{"foreign-module", "missing-module"}) {
                ApplicationDocument invalid = draft(module);
                Assertions.assertThrows(ObjectException.class, () -> documents.saveWorkspaceDocument(invalid, "author"));
                Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where DOC_ID=?", Integer.class, invalid.getDocId()));
            }
            documents.saveSingletonDocument("app", ApplicationDocument.DOC_TYPE_WORKSPACE, JSONObject.of("fileTree", JSONObject.of("nodes", JSONArray.of(
                    JSONObject.of("id", "api-node", "remoteId", "native-api", "type", "file", "fileType", "api")))).toJSONString(), "author");
            Assertions.assertEquals("native-api", identities.resolve("app", "node", "api", "api-node"));
            MockHttpServletRequest request = new MockHttpServletRequest();
            request.addHeader(ResourceIdentityManager.APPLICATION_HEADER, "app");
            request.addHeader(ResourceIdentityManager.KIND_HEADER, "node");
            Assertions.assertDoesNotThrow(() -> resolver.assertResourceScope("app", "api", "api-node", request));
            Assertions.assertThrows(ObjectException.class, () -> resolver.assertResourceScope("another-app", "api", "api-node", request));
        } finally {
            source.destroy();
        }
    }

    private static ApplicationDocument draft(String module) {
        ApplicationDocument draft = new ApplicationDocument();
        draft.setDocId(UUID.randomUUID().toString().replace("-", "")); draft.setApplicationId("app");
        draft.setModuleId(module); draft.setDocType("requirement"); draft.setDocName("Startup ownership check");
        draft.setDocContent("Reviewed requirement"); return draft;
    }

    @Configuration(proxyBeanMethods = false)
    @EnableTransactionManagement(proxyTargetClass = true)
    static class TransactionConfiguration {
        @Bean
        PlatformTransactionManager transactionManager(DataSource source) {
            return new DataSourceTransactionManager(source);
        }
    }
}
