package net.locode.platform.system.sso;

import net.locode.platform.system.service.impl.SsoManagerImpl;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 验证 {@link SsoManagerImpl#buildUserWord} 的拼接（SSO 用户在本地的稳定标识，避免与 LDAP/本地用户冲突）。
 * 这是 SSO 编排里少数不依赖 DAO/Redis、可独立验证的逻辑。
 */
class SsoUserWordTest {

    @Test
    void buildUserWord_combinesTopUnitTypeSubject() {
        assertEquals("tenantA:CAS:alice", SsoManagerImpl.buildUserWord("tenantA", "CAS", "alice"));
        assertEquals("system:OIDC:u123", SsoManagerImpl.buildUserWord("system", "OIDC", "u123"));
    }
}
