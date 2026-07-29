package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.McpAccessTokenDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.McpAccessTokenCreateRequest;
import net.locode.platform.system.dto.McpAccessTokenCreateResponse;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.McpAccessToken;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

class McpAccessTokenManagerImplTest {

    @Test
    void createsHashOnlyTokenAndAuthenticatesRealUser() {
        MemoryTokenDao tokenDao = new MemoryTokenDao();
        McpAccessTokenManagerImpl manager = manager(tokenDao, activeUser());
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setTokenName("Codex");
        request.setClientName("Codex");

        McpAccessTokenCreateResponse response = manager.createToken(
                "user-1", request, "127.0.0.1");
        McpAccessToken stored = tokenDao.getObjectById(response.getTokenId());
        McpAccessTokenPrincipal principal = manager.authenticate(response.getToken(), "127.0.0.2");

        Assertions.assertTrue(response.getToken().startsWith("loc_pat_"));
        Assertions.assertNotNull(stored);
        Assertions.assertNotNull(stored.getTokenSecretHash());
        Assertions.assertFalse(response.getToken().contains(stored.getTokenSecretHash()));
        Assertions.assertEquals("ACTIVE", response.getStatus());
        Assertions.assertEquals(List.of("locode:mcp"), response.getScopes());
        Assertions.assertEquals("user-1", principal.getUserInfo().getUserCode());
        Assertions.assertNotNull(stored.getLastUsedTime());
        Assertions.assertEquals("127.0.0.1", stored.getCreateIp());
        Assertions.assertEquals("127.0.0.2", stored.getLastUsedIp());
    }

    @Test
    void revokedTokenStopsAuthenticatingWithoutChangingUser() {
        MemoryTokenDao tokenDao = new MemoryTokenDao();
        McpAccessTokenManagerImpl manager = manager(tokenDao, activeUser());
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setTokenName("Codex");
        request.setClientName("Codex");
        McpAccessTokenCreateResponse response = manager.createToken(
                "user-1", request, "127.0.0.1");

        manager.revokeToken("user-1", response.getTokenId());

        Assertions.assertNull(manager.authenticate(response.getToken(), "127.0.0.2"));
        Assertions.assertEquals("REVOKED", manager.listTokens("user-1").get(0).getStatus());
    }

    @Test
    void rejectsDisabledUserAndInvalidExpiry() {
        UserInfo disabledUser = activeUser();
        disabledUser.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE);
        McpAccessTokenManagerImpl disabledManager = manager(new MemoryTokenDao(), disabledUser);
        McpAccessTokenCreateRequest request = new McpAccessTokenCreateRequest();
        request.setTokenName("Codex");
        request.setClientName("Codex");

        Assertions.assertThrows(ObjectException.class,
                () -> disabledManager.createToken("user-1", request, "127.0.0.1"));

        UserInfo activeUser = activeUser();
        McpAccessTokenManagerImpl activeManager = manager(new MemoryTokenDao(), activeUser);
        request.setExpiresInDays(366);
        Assertions.assertThrows(ObjectException.class,
                () -> activeManager.createToken("user-1", request, "127.0.0.1"));
    }

    @Test
    void enforcesTheConfiguredActiveTokenLimit() {
        MemoryTokenDao tokenDao = new MemoryTokenDao();
        McpAccessTokenManagerImpl manager = manager(tokenDao, activeUser());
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

    private static McpAccessTokenManagerImpl manager(MemoryTokenDao tokenDao, UserInfo userInfo) {
        McpAccessTokenManagerImpl manager = new McpAccessTokenManagerImpl();
        UserInfoDao userInfoDao = new UserInfoDao() {
            @Override
            public UserInfo getObjectById(Object userCode) {
                return userInfo.getUserCode().equals(userCode) ? userInfo : null;
            }
        };
        AuthProperties properties = new AuthProperties();
        properties.getMcpToken().setEnabled(true);
        properties.getMcpToken().setDefaultExpireDays(90);
        properties.getMcpToken().setMaxExpireDays(365);
        properties.getMcpToken().setMaxActiveTokens(10);
        ReflectionTestUtils.setField(manager, "mcpAccessTokenDao", tokenDao);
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

    private static class MemoryTokenDao extends McpAccessTokenDao {

        private final Map<String, McpAccessToken> store = new LinkedHashMap<>();

        @Override
        public McpAccessToken getObjectById(Object tokenId) {
            return store.get(tokenId);
        }

        @Override
        public void saveNewObject(McpAccessToken token) {
            store.put(token.getTokenId(), token);
        }

        @Override
        public int updateObject(String[] fields, McpAccessToken token) {
            store.put(token.getTokenId(), token);
            return 1;
        }

        @Override
        public List<McpAccessToken> listObjectsByProperties(Map<String, Object> properties) {
            List<McpAccessToken> result = new ArrayList<>();
            for (McpAccessToken token : store.values()) {
                if (properties.get("userCode").equals(token.getUserCode())) {
                    result.add(token);
                }
            }
            return result;
        }
    }
}
