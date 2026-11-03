package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.dde.dto.ApiDocView;
import net.locode.platform.dde.engine.impl.RouteMetadataImpl;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ApiDocAssembler;
import org.apache.commons.lang3.tuple.Pair;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.UUID;

class OptApiRouteQueryTest {
    private SingleConnectionDataSource dataSource;
    private OptApiInfoDao dao;

    @BeforeEach
    void setup() {
        dataSource = new SingleConnectionDataSource("jdbc:h2:mem:api_route_" + UUID.randomUUID(), "sa", "", true);
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("create table F_OPT_API_INFO (OPT_API_ID varchar(64), ROUTE_URL varchar(200), "
                + "TASK_TYPE varchar(1), APPLICATION_ID varchar(64), IS_DELETED varchar(1))");
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)", "original-get", "/query", "G", "app-a", "F");
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)", "original-post", "/save", "P", "app-a", "F");
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)", "other-app", "/query", "G", "app-b", "F");
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)", "deleted", "/deleted", "G", "app-a", "T");
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)", "no-route", null, "G", "app-a", "F");
        dao = new OptApiInfoDao();
        dao.setDataSource(dataSource);
    }

    @AfterEach
    void close() {
        dataSource.destroy();
    }

    @Test
    void publishedRouteQueryRetainsApplicationAndDeletedBoundaries() {
        JSONArray routes = dao.listApiWithRoute("app-a");
        Assertions.assertNotNull(routes);
        Assertions.assertEquals(2, routes.size());
        Assertions.assertTrue(routes.stream().map(row -> ((com.alibaba.fastjson2.JSONObject) row).getString("optApiId"))
                .allMatch(id -> List.of("original-get", "original-post").contains(id)));
    }

    @Test
    void nativeGatewayLookupResolvesExistingMethodsWithoutCrossApplicationRoutes() {
        RouteMetadataImpl routes = new RouteMetadataImpl();
        ReflectionTestUtils.setField(routes, "optApiInfoDao", dao);
        Pair<String, List<String>> get = routes.mapUrlToApiId("/apis/dde/fake/gateway/app-a/query", "GET");
        Assertions.assertNotNull(get);
        Assertions.assertEquals("original-get", get.getLeft());
        Assertions.assertEquals("original-post", routes.mapUrlToApiId("/apis/dde/fake/gateway/app-a/save", "POST").getLeft());
        Assertions.assertEquals("other-app", routes.mapUrlToApiId("/apis/dde/fake/gateway/app-b/query", "GET").getLeft());
        Assertions.assertNull(routes.mapUrlToApiId("/apis/dde/fake/gateway/app-a/deleted", "GET"));
        Assertions.assertNull(routes.mapUrlToApiId("/apis/dde/fake/gateway/app-a/query", "POST"));
    }

    @Test
    void assembledNormalGatewayUrlsRoundTripThroughPublishedApplicationMethodAndDeletedBoundaries() {
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)",
            "scoped-get", "/app-a/query", "G", "app-a", "F");
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)",
            "scoped-post", "/app-a/query", "P", "app-a", "F");
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)",
            "scoped-other", "/app-a/query", "G", "app-b", "F");
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)",
            "scoped-deleted", "/app-a/deleted", "G", "app-a", "T");
        jdbc.update("insert into F_OPT_API_INFO values (?, ?, ?, ?, ?)",
            "encoded-application", "/app-a/query", "G", "App+Case", "F");
        RouteMetadataImpl routes = new RouteMetadataImpl();
        ReflectionTestUtils.setField(routes, "optApiInfoDao", dao);

        Assertions.assertEquals("scoped-get", resolveDocument(routes, "app-a", "/app-a/query", "G"));
        Assertions.assertEquals("scoped-post", resolveDocument(routes, "app-a", "/app-a/query", "P"));
        Assertions.assertEquals("scoped-other", resolveDocument(routes, "app-b", "/app-a/query", "G"));
        Assertions.assertEquals("encoded-application", resolveDocument(routes, "App+Case", "/app-a/query", "G"));
        Assertions.assertNull(mapDocument(routes, "app-a", "/app-a/query", "D"));
        Assertions.assertNull(mapDocument(routes, "app-a", "/app-a/deleted", "G"));
        Assertions.assertNull(mapDocument(routes, "missing-app", "/app-a/query", "G"));
    }

    private String resolveDocument(RouteMetadataImpl routes, String applicationId, String routeUrl, String taskType) {
        Pair<String, List<String>> resolved = mapDocument(routes, applicationId, routeUrl, taskType);
        Assertions.assertNotNull(resolved);
        return resolved.getLeft();
    }

    private Pair<String, List<String>> mapDocument(RouteMetadataImpl routes, String applicationId,
                                                   String routeUrl, String taskType) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("document-fixture");
        api.setApplicationId(applicationId);
        api.setRouteUrl(routeUrl);
        api.setTaskType(taskType);
        ApiDocView view = ApiDocAssembler.buildApiDoc(api, null, null);
        return routes.mapUrlToApiId("/apis" + view.getGatewayUrl(), view.getHttpMethod());
    }

}
