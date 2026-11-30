package net.locode.platform.framework.filter;

import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.system.dto.McpAccessTokenCreateRequest;
import net.locode.platform.system.dto.McpAccessTokenCreateResponse;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.dto.McpAccessTokenView;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;

class McpAccessTokenAuthenticationFilterTest {

    @ParameterizedTest
    @CsvSource({
            "GET,context/Mod_1-A,200",
            "POST,context/Mod_1-A,200",
            "GET,assignment-context/Mod_1-A,200",
            "POST,organization-dictionary/Mod_1-A,200",
            "POST,assignment-context/Mod_1-A,403",
            "GET,organization-dictionary/Mod_1-A,403",
            "PUT,context/Mod_1-A,403",
            "DELETE,context/Mod_1-A,403",
            "POST,role,403",
            "GET,context/,403",
            "GET,context/Mod_1-A/extra,403",
            "GET,context/Mod%2F1,403"
    })
    void onlyDedicatedFlowModuleMethodsReachTheController(String method, String route, int status) throws Exception {
        StubManager manager = new StubManager();
        MockHttpServletRequest request = request(method, "/apis/flow/module/" + route);
        request.addHeader("Authorization", "Bearer loc_pat_test.synthetic");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        new McpAccessTokenAuthenticationFilter(manager).doFilter(request, response, chain);
        Assertions.assertEquals(status, response.getStatus());
        Assertions.assertEquals(status == 200, chain.getRequest() != null);
        Assertions.assertEquals(status == 200, McpAccessTokenAuthenticationContext.getPrincipal(request) != null);
    }

    @ParameterizedTest
    @CsvSource({"GET,capabilities,200", "POST,capabilities,403", "POST,search,200", "POST,source_register,200", "POST,release_publish,200",
            "POST,release_publish_batch,200", "GET,release_publish_batch,403",
            "POST,candidate_delete,200", "POST,review_submit,403", "POST,review_decide,403", "POST,release_withdraw,403", "GET,candidate_read,403",
            "POST,candidate_create/extra,403"})
    void knowledgeDelegationAdmitsOnlyMcpRoutes(String method, String route, int status) throws Exception {
        MockHttpServletRequest request = request(method, "/apis/specialty/" + route);
        request.addHeader("Authorization", "Bearer loc_pat_test.synthetic");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        new McpAccessTokenAuthenticationFilter(new StubManager()).doFilter(request, response, chain);
        Assertions.assertEquals(status, response.getStatus());
        Assertions.assertEquals(status == 200, chain.getRequest() != null);
    }

    @ParameterizedTest
    @CsvSource({"GET,/specialty/capabilities,200", "POST,/specialty/search,200",
            "POST,/specialty/candidate_create,200", "POST,/specialty/release_publish,200",
            "POST,/specialty/release_publish_batch,200", "POST,/specialty/release_publish_batch/extra,403",
            "POST,/specialty/release_withdraw,403", "GET,/sys/auth/currentUser,403",
            "GET,/sys/auth/userTenants,403", "GET,/app/info,403",
            "POST,/app/workspace/app-1/commit,403", "POST,/sys/mcp/tokens,403"})
    void limitsSpecialtyScopedTokenToKnowledgeRoutes(String method, String route, int status) throws Exception {
        StubManager manager = new StubManager();
        manager.scopes = McpAccessTokenManager.SPECIALTY_SCOPE;
        MockHttpServletRequest request = request(method, "/apis" + route);
        request.addHeader("Authorization", "Bearer loc_pat_test.specialty");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        new McpAccessTokenAuthenticationFilter(manager).doFilter(request, response, chain);
        Assertions.assertEquals(status, response.getStatus());
        Assertions.assertEquals(status == 200, chain.getRequest() != null);
        Assertions.assertEquals(status == 200, McpAccessTokenAuthenticationContext.getPrincipal(request) != null);
    }

    @Test
    void authenticatesProjectVersionRoutesAndKeepsDownstreamProjectAuthorization() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String git = "/apis/app/git/Test_01-A/", version = "/apis/app/version/Test_01-A/";
        String sha = "a".repeat(40), id = "V".repeat(22);
        String[][] routes = {
                {"GET", git + "config"}, {"GET", git + "status"}, {"GET", git + "commits"},
                {"GET", git + "commits/" + sha}, {"GET", git + "commits/" + sha + "/files"},
                {"GET", git + "object-current"}, {"GET", git + "object-history"},
                {"POST", git + "snapshot-plans"}, {"POST", git + "snapshots"}, {"POST", git + "object-commits"},
                {"GET", version + "releases"}, {"GET", version + "releases/" + id},
                {"GET", version + "operations"}, {"GET", version + "operations/" + id},
                {"POST", version + "release-plans"}, {"POST", version + "releases"}
        };
        for (String[] route : routes) {
            MockHttpServletRequest request = request(route[0], route[1]);
            request.addHeader("Authorization", "Bearer loc_pat_test.synthetic");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, (req, res) -> response.setStatus(403));
            Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request), route[1]);
            Assertions.assertEquals(403, response.getStatus(), route[1]);
            Assertions.assertNull(request.getSession(false));
        }
        Assertions.assertEquals(routes.length, manager.calls.get());
    }

    @Test
    void rejectsOtherGitActionsAndMalformedVersionRoutesBeforeAuthenticating() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String git = "/apis/app/git/Test_01-A/", version = "/apis/app/version/Test_01-A/";
        String sha = "a".repeat(40), id = "V".repeat(22);
        String[][] routes = {
                {"PUT", git + "config"}, {"POST", git + "connection-tests"},
                {"POST", git + "sync-plans"}, {"POST", git + "syncs"}, {"GET", git + "diffs"},
                {"GET", git + "snapshot-plans/" + id + "/archive"}, {"GET", git + "snapshots"},
                {"DELETE", git + "commits/" + sha}, {"GET", git + "commits/HEAD/files"},
                {"GET", git + "commits/" + "A".repeat(40)}, {"GET", git + "commits/" + sha + "/files/other"},
                {"GET", "/apis/app/git/app%2Fextra/status"}, {"GET", "/apis/app/git/../status"},
                {"POST", version + "restore-plans"}, {"POST", version + "restores"},
                {"POST", version + "import-sessions"}, {"POST", version + "operations/resolutions"},
                {"POST", version + "operations/" + id + "/retries"}, {"POST", version + "operations/" + id + "/abandon"},
                {"POST", version + "operations/" + id + "/sync-abandonments"},
                {"GET", version + "operations/" + id + "/retries"}, {"GET", version + "operations/short"},
                {"GET", version + "releases/" + id + "/archive"}, {"GET", version + "release-plans/" + id + "/archive"}, {"GET", version + "release-plans"},
                {"PATCH", version + "releases"}, {"GET", "/apis/app/version/app;param/releases"}
        };
        for (String[] route : routes) {
            MockHttpServletRequest request = request(route[0], route[1]);
            request.addHeader("Authorization", "Bearer loc_pat_test.synthetic");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            Assertions.assertEquals(403, response.getStatus(), route[0] + " " + route[1]);
            Assertions.assertNull(chain.getRequest());
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void acceptsOnlyTheExactReadOnlyTableDesignDiagnosticAndKeepsDownstreamAuthorization() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("POST", "/apis/app/document/validate-table-design/app_1-A");
        request.addHeader("Authorization", "Bearer loc_pat_test.synthetic");
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicInteger calls = new AtomicInteger();
        filter.doFilter(request, response, (req, res) -> {
            Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
            calls.incrementAndGet(); ((jakarta.servlet.http.HttpServletResponse) res).setStatus(403);
        });
        Assertions.assertEquals(1, calls.get()); Assertions.assertEquals(403, response.getStatus());
        Assertions.assertEquals(1, manager.calls.get()); Assertions.assertNull(request.getSession(false));
    }

    @Test
    void rejectsOtherTableDesignMethodsSubpathsEncodedSelectorsAndGenericDocumentWrites() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        for (String[] item : new String[][] {
                {"GET", "/apis/app/document/validate-table-design/app"},
                {"PUT", "/apis/app/document/validate-table-design/app"},
                {"DELETE", "/apis/app/document/validate-table-design/app"},
                {"POST", "/apis/app/document/validate-table-design/"},
                {"POST", "/apis/app/document/validate-table-design/app/extra"},
                {"POST", "/apis/app/document/validate-table-design/app/"},
                {"POST", "/apis/app/document/validate-table-design/app%2F1"},
                {"POST", "/apis/app/document/validate-table-design/../app"},
                {"POST", "/apis/app/document/validate-table-design/app;extra"},
                {"POST", "/apis/app/document"}, {"PUT", "/apis/app/document"}}) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization", "Bearer loc_pat_test.synthetic");
            MockHttpServletResponse response = new MockHttpServletResponse(); MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
            Assertions.assertNull(chain.getRequest());
        }
        Assertions.assertEquals(0, manager.calls.get());
    }



    @Test
    void rejectsUnsupportedDocumentReadsBeforeAuthentication() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"GET", "/apis/app/document/app-1/workspace"},
                {"GET", "/apis/app/document/app-1/plan"},
                {"GET", "/apis/app/document/document-1"},
        };
        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization", "Bearer loc_pat_test.document_contract");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
            Assertions.assertNull(chain.getRequest());
            Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
            Assertions.assertNull(request.getSession(false));
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void authenticatesOnlyExactSinglePublishedContractReadsBeforeDownstreamDevelopmentAuthorization() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/dde/info/published/api_1-A");
        request.addHeader("Authorization", "Bearer loc_pat_test.published_contract");
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicInteger chainCalls = new AtomicInteger();
        filter.doFilter(request, response, (req, res) -> {
            Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
            chainCalls.incrementAndGet();
            ((jakarta.servlet.http.HttpServletResponse) res).setStatus(403);
        });
        Assertions.assertEquals(1, manager.calls.get());
        Assertions.assertEquals(1, chainCalls.get());
        Assertions.assertEquals(403, response.getStatus());
        Assertions.assertNull(request.getSession(false));
    }

    @Test
    void rejectsPublishedContractMutationsMalformedSubtreesAndBusinessMetadataWithoutAuthenticating() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"POST", "/apis/dde/info/published/api-1"},
                {"PUT", "/apis/dde/info/published/api-1"},
                {"PATCH", "/apis/dde/info/published/api-1"},
                {"DELETE", "/apis/dde/info/published/api-1"},
                {"HEAD", "/apis/dde/info/published/api-1"},
                {"OPTIONS", "/apis/dde/info/published/api-1"},
                {"GET", "/apis/dde/info/published"},
                {"GET", "/apis/dde/info/published/"},
                {"GET", "/apis/dde/info/published//api-1"},
                {"GET", "/apis/dde/info/published/api-1/extra"},
                {"GET", "/apis/dde/info/published/api-1/"},
                {"GET", "/apis/dde/info/published/.."},
                {"GET", "/apis/dde/info/published/api-1;extra"},
                {"GET", "/apis/dde/info/published;extra/api-1"},
                {"GET", "/apis/dde/info/publishedOther/api-1"},
                {"GET", "/apis/dde/info/published%2fapi-1"},
                {"GET", "/apis/dde/info/published%5capi-1"},
                {"GET", "/apis/dde/info/published/api%2f1"},
                {"GET", "/apis/dde/info/published/api%2F1"},
                {"GET", "/apis/dde/info/published/api%252f1"},
                {"GET", "/apis/dde/info/published/api%5c1"},
                {"GET", "/apis/dde/meta/api-1"},
                {"GET", "/apis/dde/meta/mcp-tools"}
        };
        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization", "Bearer loc_pat_test.published_contract");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
            Assertions.assertNull(chain.getRequest());
            Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
            Assertions.assertNull(request.getSession(false));
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void authenticatesExactMenuSnapshotAndAtomicBatchWithoutBlockingOrdinaryModuleCrud() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"GET", "/apis/app/module/menu/app-1"},
                {"PUT", "/apis/app/module/menu/app_1"},
                {"GET", "/apis/app/module/menu"},
                {"DELETE", "/apis/app/module/menu"},
                {"GET", "/apis/app/module/menu-other"},
                {"POST", "/apis/app/module"},
                {"PUT", "/apis/app/module"},
                {"DELETE", "/apis/app/module/module-1"},
                {"GET", "/apis/app/module/list/app-1"}
        };
        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization", "Bearer loc_pat_test.menu_contract");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            Assertions.assertSame(request, chain.getRequest(), item[0] + " " + item[1]);
            Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
            Assertions.assertNull(request.getSession(false));
        }
        Assertions.assertEquals(requests.length, manager.calls.get());
    }

    @Test
    void rejectsMalformedMenuSubtreeAndEveryMethodExceptSnapshotGetOrAtomicPutBeforeAuthentication() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"POST", "/apis/app/module/menu/app-1"},
                {"PATCH", "/apis/app/module/menu/app-1"},
                {"DELETE", "/apis/app/module/menu/app-1"},
                {"HEAD", "/apis/app/module/menu/app-1"},
                {"OPTIONS", "/apis/app/module/menu/app-1"},
                {"GET", "/apis/app/module/menu/"},
                {"PUT", "/apis/app/module/menu/"},
                {"GET", "/apis/app/module/menu/app-1/extra"},
                {"PUT", "/apis/app/module/menu/app-1/"},
                {"GET", "/apis/app/module/menu//app-1"},
                {"PUT", "/apis/app/module/menu/../app-1"},
                {"GET", "/apis/app/module/menu/app-1;extra"},
                {"GET", "/apis/app/module/menu/app%2f1"},
                {"PUT", "/apis/app/module/menu/app%2F1"},
                {"GET", "/apis/app/module/menu/app%252f1"},
                {"PUT", "/apis/app/module/menu/app%5c1"}
        };
        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization", "Bearer loc_pat_test.menu_contract");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
            Assertions.assertNull(chain.getRequest());
            Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void authenticatesOnlyApplicationBoundPermissionCatalogScopeAndAtomicGrantRoutes() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"GET", "/apis/sys/power/application/app-1/roles"},
                {"GET", "/apis/dde/optScope/application/app-1"},
                {"GET", "/apis/sys/power/rolePower/reader/application/app-1"},
                {"PUT", "/apis/sys/power/rolePower/reader/application/app-1"}
        };
        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization", "Bearer loc_pat_test.permission_contract");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            Assertions.assertSame(request, chain.getRequest(), item[1]);
            Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
            Assertions.assertNull(request.getSession(false));
        }
        Assertions.assertEquals(requests.length, manager.calls.get());
    }

    @Test
    void refusesTenantRolePersonnelAndUnscopedOrMalformedPermissionRequestsBeforeAuthentication() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"GET", "/apis/sys/power/topUnitRole/tenant-1"},
                {"GET", "/apis/sys/power/appRole/app-1"},
                {"GET", "/apis/sys/power/role/reader"},
                {"GET", "/apis/sys/power/userRole/user-1"},
                {"GET", "/apis/sys/power/rolePower/reader"},
                {"GET", "/apis/sys/power/rolePower/target/A/api-1"},
                {"DELETE", "/apis/sys/power/rolePower/reader/A/api-1"},
                {"DELETE", "/apis/sys/power/rolePower/reader/application/app-1"},
                {"POST", "/apis/sys/power/rolePower/reader/application/app-1"},
                {"PATCH", "/apis/sys/power/rolePower/reader/application/app-1"},
                {"GET", "/apis/sys/power/rolePower/reader/application/app-1/extra"},
                {"GET", "/apis/sys/power/rolePower/../application/app-1"},
                {"PUT", "/apis/sys/power/rolePower/reader/application/app%2f1"},
                {"GET", "/apis/sys/power/application/app-1/roles/extra"},
                {"GET", "/apis/sys/power/application/app-1;extra/roles"},
                {"POST", "/apis/sys/power/application/app-1/roles"},
                {"GET", "/apis/dde/optScope/application/"},
                {"GET", "/apis/dde/optScope/application/app-1/extra"},
                {"GET", "/apis/dde/optScope/module/module-1"},
                {"POST", "/apis/dde/optScope/application/app-1"},
                {"PUT", "/apis/dde/optScope/application/app-1"},
                {"GET", "/apis/flow/task/userTasks"},
                {"GET", "/apis/sys/mcp/tokens"}
        };
        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization", "Bearer loc_pat_test.permission_contract");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
            Assertions.assertNull(chain.getRequest());
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void authenticatesBearerPatWithoutCreatingSession() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/app/module/list/app-1");
        request.addHeader("Authorization", "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
        Assertions.assertNull(request.getSession(false));
        Assertions.assertEquals(1, manager.calls.get());
    }

    @Test
    void allowsApplicationDocumentSummaryReadForContextWithoutCreatingSession() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/app/document/list/app-1");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
        Assertions.assertNull(request.getSession(false));
        Assertions.assertEquals(1, manager.calls.get());
    }

    @Test
    void rejectsDocumentWritesAndPathsOutsideTheSummaryEndpoint() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"POST", "/apis/app/document/list/app-1"},
                {"PUT", "/apis/app/document/list/app-1"},
                {"PATCH", "/apis/app/document/list/app-1"},
                {"DELETE", "/apis/app/document/list/app-1"},
                {"GET", "/apis/app/document/list/"},
                {"GET", "/apis/app/document/list/app-1/extra"},
                {"GET", "/apis/app/document/listing/app-1"},
                {"GET", "/apis/app/document/doc-1"},
                {"POST", "/apis/app/document"},
        };

        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
            Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void allowsPostingApplicationResourceAssociationForPat() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("POST", "/apis/app/info/resources");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals(1, manager.calls.get());
    }

    @Test
    void rejectsOtherApplicationMutationsForPat() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"POST", "/apis/app/info"},
                {"PUT", "/apis/app/info"},
                {"DELETE", "/apis/app/info/resources/app-1/resource-1"},
                {"POST", "/apis/app/info/resources/extra"}
        };

        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void allowsPatchGatewayRunsWithinTheMcpScope() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("PATCH", "/apis/dde/run/api-1");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals(1, manager.calls.get());
    }

    @Test
    void allowsOnlyWorkspaceV2ReadAndCommitEndpointsForPat() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"GET", "/apis/app/workspace/app-1/snapshot"},
                {"GET", "/apis/app/workspace/app-1/changes"},
                {"POST", "/apis/app/workspace/app-1/contents:batch"},
                {"POST", "/apis/app/workspace/app-1/commit"},
                {"GET", "/apis/app/workspace/app-1/operations/locode-stage_a-1"},
                {"POST", "/apis/app/workspace/app-1/operations/locode-stage_a-1/resolve-uncertain"}
        };

        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(200, response.getStatus(), item[0] + " " + item[1]);
        }
        Assertions.assertEquals(requests.length, manager.calls.get());
    }

    @Test
    void rejectsWorkspaceModeWrongMethodsAndUnknownWorkspaceEndpointsForPat() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"POST", "/apis/app/workspace/app-1/mode"},
                {"POST", "/apis/app/workspace/app-1/snapshot"},
                {"GET", "/apis/app/workspace/app-1/commit"},
                {"DELETE", "/apis/app/workspace/app-1/changes"},
                {"GET", "/apis/app/workspace/app-1/unknown"},
                {"GET", "/apis/app/workspace/app-1/snapshot/extra"},
                {"GET", "/apis/app/workspace//snapshot"},
                {"POST", "/apis/app/workspace/app-1/operations/op-1"},
                {"DELETE", "/apis/app/workspace/app-1/operations/op-1"},
                {"GET", "/apis/app/workspace/app-1/operations/op-1/resolve-uncertain"},
                {"PUT", "/apis/app/workspace/app-1/operations/op-1/resolve-uncertain"},
                {"POST", "/apis/app/workspace/app-1/operations/op-1/resolve-uncertain/extra"},
                {"POST", "/apis/app/workspace/app-1/operations//resolve-uncertain"},
                {"POST", "/apis/app/workspace/app-1/operations/../resolve-uncertain"},
                {"POST", "/apis/app/workspace/app-1/operations/%2e%2e/resolve-uncertain"},
                {"POST", "/apis/app/workspace/app-1/operations/op%2f1/resolve-uncertain"},
                {"POST", "/apis/app/workspace/app-1/operations/op;extra/resolve-uncertain"},
                {"POST", "/apis/app/workspace//operations/op-1/resolve-uncertain"}
        };

        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void passesExistingSessionHeaderWithoutCallingPatManager() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("x-auth-token", "6726b5d9-8905-4272-95ab-c9044fe8fd8a");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void passesCookieOnlyNoCredentialAndM2mRequestsWithoutCallingPatManager() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        List<MockHttpServletRequest> requests = List.of(
                request("GET", "/apis/sys/auth/currentUser"),
                requestWithHeader("Cookie", "SESSION=browser-session"),
                requestWithHeader("Authorization", "Bearer ordinary-m2m-jwt"));

        for (MockHttpServletRequest request : requests) {
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(200, response.getStatus());
            Assertions.assertNull(request.getSession(false));
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void rejectsPatOutsideMcpScope() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("POST", "/apis/sys/mcp/tokens");
        request.addHeader("x-auth-token",
                "loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(403, response.getStatus());
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void rejectsMixedPatAndSessionCredentials() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        request.addHeader("x-auth-token", "6726b5d9-8905-4272-95ab-c9044fe8fd8a");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(400, response.getStatus());
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void rejectsPatTogetherWithBrowserCookies() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        request.addHeader("Cookie", "SESSION=browser-session");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(400, response.getStatus());
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void rejectsInvalidPatWithoutFallingBack() throws Exception {
        StubManager manager = new StubManager();
        manager.valid = false;
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("x-auth-token",
                "loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(401, response.getStatus());
        Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
    }

    @ParameterizedTest
    @MethodSource("tokenStoreFailures")
    void returns503ForPatWhenStoreIsUnavailableWithoutFallingBackOrCreatingSession(
            DataAccessException failure)
            throws Exception {
        StubManager manager = new StubManager();
        manager.storeFailure = failure;
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicInteger chainCalls = new AtomicInteger();

        filter.doFilter(request, response, (req, res) -> chainCalls.incrementAndGet());

        Assertions.assertEquals(503, response.getStatus());
        Assertions.assertTrue(response.getContentAsString().contains("temporarily_unavailable"));
        Assertions.assertEquals(0, chainCalls.get());
        Assertions.assertNull(request.getSession(false));
        Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
    }

    private static Stream<DataAccessException> tokenStoreFailures() {
        return Stream.of(
                new DataAccessResourceFailureException("PAT storage unavailable"),
                new CannotGetJdbcConnectionException("PAT storage unavailable"));
    }

    @Test
    void authenticatesDraftRunsAndPassesThemToDownstreamAuthorization() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        for (String method : List.of("GET", "POST", "PUT", "DELETE")) {
            MockHttpServletRequest request = request(method, "/apis/dde/runDraft/api-1");
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            AtomicInteger chainCalls = new AtomicInteger();

            filter.doFilter(request, response, (req, res) -> {
                Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
                chainCalls.incrementAndGet();
                ((jakarta.servlet.http.HttpServletResponse) res).setStatus(403);
            });

            Assertions.assertEquals(1, chainCalls.get(), method);
            Assertions.assertEquals(403, response.getStatus(), method);
            Assertions.assertNull(request.getSession(false));
        }
        Assertions.assertEquals(4, manager.calls.get());
    }

    @Test
    void rejectsDraftLookalikePathsAndUnsupportedMethods() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"POST", "/apis/dde/runDraftOther/api-1"},
                {"POST", "/apis/dde/runDraft-admin/api-1"},
                {"TRACE", "/apis/dde/runDraft/api-1"}
        };
        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();

            filter.doFilter(request, response, chain);

            Assertions.assertEquals(403, response.getStatus());
            Assertions.assertNull(chain.getRequest());
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void rejectsInvalidPatForDraftExecution() throws Exception {
        StubManager manager = new StubManager();
        manager.valid = false;
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("POST", "/apis/dde/runDraft/api-1");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        Assertions.assertEquals(401, response.getStatus());
        Assertions.assertEquals(1, manager.calls.get());
        Assertions.assertNull(chain.getRequest());
        Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
    }

    @Test
    void allowsMcpOntologyContextReads() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"GET", "/apis/app/ontology/candidates/app-1/module-1"},
                {"GET", "/apis/app/ontology/candidates/app-1/module-1/candidate-1"},
                {"GET", "/apis/app/ontology/draft/generation-context/app-1/module-1"},
                {"GET", "/apis/app/ontology/context/scope/app-1/module-1"},
                {"GET", "/apis/app/ontology/context/summary/ontology-1"},
                {"GET", "/apis/app/ontology/context/full/ontology-1/object-1"},
                {"GET", "/apis/app/ontology/context/neighborhood/ontology-1/object-1"},
        };
        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();

            filter.doFilter(request, response, chain);

            Assertions.assertEquals(200, response.getStatus(), item[1]);
            Assertions.assertSame(request, chain.getRequest(), item[1]);
            Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
            Assertions.assertNull(request.getSession(false));
        }
        Assertions.assertEquals(requests.length, manager.calls.get());
    }

    @Test
    void rejectsOntologyMutationsAndMalformedOrWrongMethodMcpEndpoints() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"GET", "/apis/app/ontology/meta/schema"},
                {"POST", "/apis/app/ontology/draft/validate/app-1/module-1"},
                {"POST", "/apis/app/ontology/draft/drift/app-1/module-1"},
                {"POST", "/apis/app/ontology/meta/schema"},
                {"PUT", "/apis/app/ontology/candidates/app-1/module-1/candidate-1"},
                {"POST", "/apis/app/ontology/candidates/app-1/module-1/candidate-1/decision"},
                {"POST", "/apis/app/ontology/draft/stage/app-1/module-1"},
                {"POST", "/apis/app/ontology/draft/approve/app-1/module-1"},
                {"POST", "/apis/app/ontology/publish/app-1/module-1"},
                {"GET", "/apis/app/ontology/draft/validate/app-1/module-1"},
                {"PUT", "/apis/app/ontology/draft/drift/app-1/module-1"},
                {"GET", "/apis/app/ontology/context/summary/ontology-1/extra"},
                {"GET", "/apis/app/ontology/candidates//module-1"},
                {"GET", "/apis/app/ontology/candidates/app-1/module-1/candidate-1/extra"},
                {"POST", "/apis/app/ontology/draft/validate/app-1/module-1/extra"},
                {"GET", "/apis/app/ontology/context/unknown/ontology-1/object-1"},
        };
        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();

            filter.doFilter(request, response, chain);

            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
            Assertions.assertNull(chain.getRequest());
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    private static MockHttpServletRequest request(String method, String uri) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, uri);
        request.setContextPath("/apis");
        return request;
    }

    private static MockHttpServletRequest requestWithHeader(String name, String value) {
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader(name, value);
        return request;
    }

    private static class StubManager implements McpAccessTokenManager {

        private final AtomicInteger calls = new AtomicInteger();
        private boolean valid = true;
        private DataAccessException storeFailure;
        private String scopes = McpAccessTokenManager.MCP_SCOPE;

        @Override
        public McpAccessTokenCreateResponse createToken(
                String userCode, McpAccessTokenCreateRequest request, String createIp) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<McpAccessTokenView> listTokens(String userCode) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void revokeToken(String userCode, String tokenId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public McpAccessTokenPrincipal authenticate(String rawToken, String lastUsedIp) {
            calls.incrementAndGet();
            if (storeFailure != null) {
                throw storeFailure;
            }
            if (!valid) {
                return null;
            }
            UserInfo userInfo = new UserInfo();
            userInfo.setUserCode("user-1");
            McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
            principal.setTokenId("token-1");
            principal.setScopes(scopes);
            principal.setUserInfo(userInfo);
            return principal;
        }
    }
}
