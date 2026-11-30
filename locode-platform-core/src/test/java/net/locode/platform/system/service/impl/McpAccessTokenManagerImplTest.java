package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.mcptoken.McpAccessTokenRecord;
import net.locode.platform.framework.mcptoken.McpAccessTokenStore;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.McpAccessTokenCreateRequest;
import net.locode.platform.system.dto.McpAccessTokenCreateResponse;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

class McpAccessTokenManagerImplTest {

    @Test
    void createsHashOnlyTokenAndAuthenticatesRealUser() {
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setTokenName("Codex");
        request.setClientName("Codex");

        McpAccessTokenCreateResponse response = manager.createToken(
                "user-1", request, "127.0.0.1");
        McpAccessTokenRecord stored = tokenStore.getById(response.getTokenId());
        McpAccessTokenPrincipal principal = manager.authenticate(response.getToken(), "127.0.0.2");

        Assertions.assertTrue(response.getToken().startsWith("loc_pat_"));
        Assertions.assertNotNull(stored);
        Assertions.assertNotNull(stored.getTokenSecretHash());
        Assertions.assertFalse(response.getToken().contains(stored.getTokenSecretHash()));
        Assertions.assertEquals("ACTIVE", response.getStatus());
        Assertions.assertEquals(List.of("locode:mcp"), response.getScopes());
        Assertions.assertEquals("user-1", principal.getUserInfo().getUserCode());
        Assertions.assertEquals("user-1", stored.getUserCode());
        Set<String> tokenFields = Arrays.stream(McpAccessTokenRecord.class.getDeclaredFields())
                .map(field -> field.getName())
                .collect(java.util.stream.Collectors.toSet());
        Set<String> createRequestFields = Arrays.stream(McpAccessTokenCreateRequest.class.getDeclaredFields())
                .map(field -> field.getName())
                .collect(java.util.stream.Collectors.toSet());
        Assertions.assertFalse(tokenFields.contains("topUnit"));
        Assertions.assertFalse(tokenFields.contains("applicationId"));
        Assertions.assertFalse(createRequestFields.contains("topUnit"));
        Assertions.assertFalse(createRequestFields.contains("applicationId"));
        Assertions.assertNotNull(stored.getLastUsedTime());
        Assertions.assertEquals("127.0.0.1", stored.getCreateIp());
        Assertions.assertEquals("127.0.0.2", stored.getLastUsedIp());
    }

    @Test
    void issuesSpecialtyScopeOnlyToSystemResourceAdministratorsAndRechecksItOnUse() {
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setScope(McpAccessTokenManager.SPECIALTY_SCOPE);
        String system = ConstValueRepo.SYSTEM_TENANT_TOP_UNIT;
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertResourceAdmin(system, "user-1")).thenCallRealMethod();
            Assertions.assertThrows(ObjectException.class, () -> manager.createToken("user-1", request, "127.0.0.1"));
            Assertions.assertTrue(manager.listTokens("user-1").isEmpty());

            security.when(() -> SecurityMetadata.isResourceAdmin(system, "user-1")).thenReturn(true);
            McpAccessTokenCreateResponse response = manager.createToken("user-1", request, "127.0.0.1");
            McpAccessTokenRecord stored = tokenStore.getById(response.getTokenId());
            Assertions.assertEquals(McpAccessTokenManager.SPECIALTY_SCOPE, stored.getScopes());
            Assertions.assertEquals(List.of(McpAccessTokenManager.SPECIALTY_SCOPE), response.getScopes());
            Assertions.assertEquals(response.getScopes(), manager.listTokens("user-1").get(0).getScopes());

            McpAccessTokenPrincipal principal = manager.authenticate(response.getToken(), "127.0.0.2");
            Assertions.assertNotNull(principal);
            Assertions.assertEquals(McpAccessTokenManager.SPECIALTY_SCOPE, principal.getScopes());

            security.when(() -> SecurityMetadata.isResourceAdmin(system, "user-1")).thenReturn(false);
            Assertions.assertNull(manager.authenticate(response.getToken(), "127.0.0.2"));
            manager.revokeToken("user-1", response.getTokenId());
            security.when(() -> SecurityMetadata.isResourceAdmin(system, "user-1")).thenReturn(true);
            Assertions.assertNull(manager.authenticate(response.getToken(), "127.0.0.2"));
        }
    }

    @Test
    void cannotRequestMultipleOrUnknownTokenScopes() {
        McpAccessTokenManagerImpl manager = manager(new MemoryTokenStore(), activeUser());
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setScope(McpAccessTokenManager.MCP_SCOPE + "," + McpAccessTokenManager.SPECIALTY_SCOPE);
        Assertions.assertThrows(ObjectException.class, () -> manager.createToken("user-1", request, "127.0.0.1"));
        Assertions.assertTrue(manager.listTokens("user-1").isEmpty());
    }

    @Test
    void revokedTokenStopsAuthenticatingWithoutChangingUser() {
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setTokenName("Codex");
        request.setClientName("Codex");
        McpAccessTokenCreateResponse response = manager.createToken(
                "user-1", request, "127.0.0.1");

        manager.revokeToken("user-1", response.getTokenId());
        manager.revokeToken("user-1", response.getTokenId());

        Assertions.assertNull(manager.authenticate(response.getToken(), "127.0.0.2"));
        Assertions.assertEquals("REVOKED", manager.listTokens("user-1").get(0).getStatus());
    }

    @Test
    void disabledUserCannotCreateOrUseToken() {
        UserInfo user = activeUser();
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, user);
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setTokenName("Codex");
        request.setClientName("Codex");
        McpAccessTokenCreateResponse response = manager.createToken(
                "user-1", request, "127.0.0.1");

        user.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE);

        Assertions.assertNull(manager.authenticate(response.getToken(), "127.0.0.2"));
        Assertions.assertThrows(ObjectException.class,
                () -> manager.createToken("user-1", request, "127.0.0.1"));
    }

    @Test
    void rejectsInvalidExpiry() {
        McpAccessTokenManagerImpl manager = manager(new MemoryTokenStore(), activeUser());
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setTokenName("Codex");
        request.setClientName("Codex");
        request.setExpiresInDays(366);

        Assertions.assertThrows(ObjectException.class,
                () -> manager.createToken("user-1", request, "127.0.0.1"));
    }

    @Test
    void createsTokenWithoutRedisPrefixWhenTheStoreDoesNotUseRedis() {
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());
        AuthProperties properties =
                (AuthProperties) ReflectionTestUtils.getField(manager, "authProperties");
        Assertions.assertNotNull(properties);
        properties.getMcpToken().setRedisKeyPrefix(" ");

        McpAccessTokenCreateResponse response = manager.createToken(
                "user-1", new McpAccessTokenCreateRequest(), "127.0.0.1");

        Assertions.assertEquals("ACTIVE", response.getStatus());
        Assertions.assertNotNull(manager.authenticate(response.getToken(), "127.0.0.2"));
    }

    @Test
    void expiredHistoryTokenCannotAuthenticateOrUpdateLastUsed() {
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());
        McpAccessTokenCreateResponse response = manager.createToken(
                "user-1", new McpAccessTokenCreateRequest(), "127.0.0.1");
        McpAccessTokenRecord stored = tokenStore.getById(response.getTokenId());
        stored.setExpireTime(new Date(0));

        Assertions.assertNull(manager.authenticate(response.getToken(), "127.0.0.2"));
        Assertions.assertNull(stored.getLastUsedTime());
        Assertions.assertEquals("EXPIRED", manager.listTokens("user-1").get(0).getStatus());
    }

    @Test
    void wrongSecretOrCorruptHashCannotAuthenticateOrUpdateLastUsed() {
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());
        McpAccessTokenCreateResponse response = manager.createToken(
                "user-1", new McpAccessTokenCreateRequest(), "127.0.0.1");
        McpAccessTokenRecord stored = tokenStore.getById(response.getTokenId());
        String rawToken = response.getToken();
        char replacement = rawToken.charAt(rawToken.length() - 1) == 'A' ? 'B' : 'A';
        String wrongToken = rawToken.substring(0, rawToken.length() - 1) + replacement;

        Assertions.assertNull(manager.authenticate(wrongToken, "127.0.0.2"));
        stored.setTokenSecretHash("invalid-hash");
        Assertions.assertNull(manager.authenticate(rawToken, "127.0.0.2"));
        Assertions.assertNull(stored.getLastUsedTime());
    }

    @Test
    void foreignOwnerCannotRevokeAndMissingTokenRevokeRemainsIdempotent() {
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());
        McpAccessTokenCreateResponse response = manager.createToken(
                "user-1", new McpAccessTokenCreateRequest(), "127.0.0.1");

        Assertions.assertThrows(ObjectException.class,
                () -> manager.revokeToken("user-2", response.getTokenId()));
        Assertions.assertNotNull(manager.authenticate(response.getToken(), "127.0.0.2"));
        Assertions.assertDoesNotThrow(() -> manager.revokeToken("user-1", "missing-token"));
        Assertions.assertDoesNotThrow(() -> manager.revokeToken("user-1", "missing-token"));
        Assertions.assertEquals("ACTIVE", manager.listTokens("user-1").get(0).getStatus());
    }

    @Test
    void repeatedTokenIdConflictsStopAfterThreeAttempts() {
        McpAccessTokenStore tokenStore = Mockito.mock(McpAccessTokenStore.class);
        Mockito.when(tokenStore.create(Mockito.any(McpAccessTokenRecord.class),
                        Mockito.anyInt(), Mockito.anyInt(), Mockito.anyInt(), Mockito.anyInt()))
                .thenReturn(McpAccessTokenStore.CreateResult.TOKEN_ID_CONFLICT);
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());

        Assertions.assertThrows(IllegalStateException.class,
                () -> manager.createToken("user-1", new McpAccessTokenCreateRequest(), "127.0.0.1"));
        Mockito.verify(tokenStore, Mockito.times(3)).create(
                Mockito.any(McpAccessTokenRecord.class), Mockito.anyInt(), Mockito.anyInt(),
                Mockito.anyInt(), Mockito.anyInt());
    }

    @Test
    void lastUsedPersistenceFailureDoesNotReturnAnAuthenticatedPrincipal() {
        MemoryTokenStore initialStore = new MemoryTokenStore();
        McpAccessTokenCreateResponse response = manager(initialStore, activeUser()).createToken(
                "user-1", new McpAccessTokenCreateRequest(), "127.0.0.1");
        McpAccessTokenStore failedStore = Mockito.mock(McpAccessTokenStore.class);
        Mockito.when(failedStore.getById(response.getTokenId()))
                .thenReturn(initialStore.getById(response.getTokenId()));
        Mockito.doThrow(new CannotGetJdbcConnectionException("PAT storage unavailable"))
                .when(failedStore).updateLastUsedIfDue(Mockito.eq(response.getTokenId()),
                        Mockito.any(Date.class), Mockito.anyString(), Mockito.anyLong());
        McpAccessTokenManagerImpl manager = manager(failedStore, activeUser());

        Assertions.assertThrows(CannotGetJdbcConnectionException.class,
                () -> manager.authenticate(response.getToken(), "127.0.0.2"));
    }

    @Test
    void enforcesTheConfiguredActiveTokenLimitAtomicallyInStore() {
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());
        AuthProperties properties =
                (AuthProperties) ReflectionTestUtils.getField(manager, "authProperties");
        Assertions.assertNotNull(properties);
        properties.getMcpToken().setMaxActiveTokens(1);
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setClientName("Codex");

        manager.createToken("user-1", request, "127.0.0.1");

        Assertions.assertThrows(ObjectException.class,
                () -> manager.createToken("user-1", request, "127.0.0.1"));
    }

    @Test
    void concurrentCreatesCannotExceedTheConfiguredActiveTokenLimit() throws Exception {
        MemoryTokenStore tokenStore = new MemoryTokenStore();
        McpAccessTokenManagerImpl manager = manager(tokenStore, activeUser());
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setClientName("Codex");
        int workers = 24;
        ExecutorService executor = Executors.newFixedThreadPool(workers);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Boolean>> futures = new ArrayList<>(workers);
            for (int i = 0; i < workers; i++) {
                futures.add(executor.submit(() -> {
                    start.await();
                    try {
                        manager.createToken("user-1", request, "127.0.0.1");
                        return true;
                    } catch (ObjectException e) {
                        return false;
                    }
                }));
            }
            start.countDown();

            long created = 0;
            for (Future<Boolean> future : futures) {
                if (future.get()) {
                    created++;
                }
            }
            Assertions.assertEquals(10, created);
            Assertions.assertEquals(10, manager.listTokens("user-1").size());
        } finally {
            executor.shutdownNow();
        }
    }

    private static McpAccessTokenManagerImpl manager(
            McpAccessTokenStore tokenStore, UserInfo userInfo) {
        McpAccessTokenManagerImpl manager = new McpAccessTokenManagerImpl();
        UserInfoDao userInfoDao = new UserInfoDao() {
            @Override
            public UserInfo getObjectById(Object userCode) {
                return userInfo.getUserCode().equals(userCode) ? userInfo : null;
            }
        };
        AuthProperties properties = new AuthProperties();
        properties.getMcpToken().setEnabled(true);
        ReflectionTestUtils.setField(manager, "mcpAccessTokenStore", tokenStore);
        ReflectionTestUtils.setField(manager, "userInfoDao", userInfoDao);
        ReflectionTestUtils.setField(manager, "authProperties", properties);
        return manager;
    }

    private static UserInfo activeUser() {
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode("user-1");
        userInfo.setUserName("测试用户");
        userInfo.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        return userInfo;
    }

    private static class MemoryTokenStore implements McpAccessTokenStore {

        private final Map<String, McpAccessTokenRecord> store = new LinkedHashMap<>();

        @Override
        public synchronized CreateResult create(
                McpAccessTokenRecord token,
                int maxActiveTokens,
                int maxRetainedTokens,
                int maxExpireDays,
                int historyRetentionDays) {
            Date now = new Date();
            long activeCount = store.values().stream()
                    .filter(value -> value.getUserCode().equals(token.getUserCode()))
                    .filter(value -> ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(value.getStatus()))
                    .filter(value -> value.getExpireTime().after(now))
                    .count();
            if (activeCount >= maxActiveTokens) {
                return CreateResult.ACTIVE_LIMIT_REACHED;
            }
            if (store.containsKey(token.getTokenId())) {
                return CreateResult.TOKEN_ID_CONFLICT;
            }
            store.put(token.getTokenId(), token);
            return CreateResult.CREATED;
        }

        @Override
        public McpAccessTokenRecord getById(String tokenId) {
            return store.get(tokenId);
        }

        @Override
        public List<McpAccessTokenRecord> listByUser(String userCode, Date now) {
            List<McpAccessTokenRecord> result = new ArrayList<>();
            for (McpAccessTokenRecord token : store.values()) {
                if (userCode.equals(token.getUserCode())) {
                    result.add(token);
                }
            }
            return result;
        }

        @Override
        public synchronized RevokeResult revoke(String userCode, String tokenId, Date now) {
            McpAccessTokenRecord token = store.get(tokenId);
            if (token == null) {
                return RevokeResult.NOT_FOUND;
            }
            if (!userCode.equals(token.getUserCode())) {
                return RevokeResult.OWNER_MISMATCH;
            }
            if (ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(token.getStatus())) {
                token.setStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE);
                token.setRevokeTime(now);
            }
            return RevokeResult.REVOKED;
        }

        @Override
        public synchronized void updateLastUsedIfDue(
                String tokenId, Date now, String lastUsedIp, long writeIntervalMillis) {
            McpAccessTokenRecord token = store.get(tokenId);
            if (token == null
                    || token.getLastUsedTime() != null
                    && now.getTime() - token.getLastUsedTime().getTime() < writeIntervalMillis) {
                return;
            }
            token.setLastUsedTime(now);
            token.setLastUsedIp(lastUsedIp);
        }
    }
}
