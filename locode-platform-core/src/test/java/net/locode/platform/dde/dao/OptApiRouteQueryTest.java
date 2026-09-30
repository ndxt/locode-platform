package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.dde.engine.impl.RouteMetadataImpl;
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
}
