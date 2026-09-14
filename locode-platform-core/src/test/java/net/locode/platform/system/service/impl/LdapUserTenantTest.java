package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.TenantUserDirectory;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import javax.naming.NamingEnumeration;
import javax.naming.directory.BasicAttributes;
import javax.naming.directory.SearchControls;
import javax.naming.directory.SearchResult;
import javax.naming.ldap.LdapContext;
import java.util.Date;
import java.util.Map;
import java.util.UUID;

class LdapUserTenantTest {
    @ParameterizedTest
    @CsvSource({"false,false,memberOf", "false,true,memberOf",
            "false,false,customGroups", "false,true,customGroups",
            "true,false,memberOf", "true,true,memberOf"})
    void syncAndFirstLoginPersistDirectoryTenantWithOrWithoutLdapGroup(
            boolean firstLogin, boolean hasGroup, String userUnitField) throws Exception {
        SingleConnectionDataSource source = new SingleConnectionDataSource(
                "jdbc:h2:mem:ldap_tenant_" + UUID.randomUUID()
                        + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(source);
            jdbc.execute("create table f_user_unit (user_unit_id varchar(32) primary key, "
                    + "unit_code varchar(32) not null, user_code varchar(32) not null, "
                    + "top_unit varchar(32) not null, user_station varchar(16) not null, "
                    + "user_rank varchar(16) not null, rel_type varchar(1) not null, "
                    + "last_update_time timestamp)");
            UserUnitDao userUnits = new UserUnitDao();
            userUnits.setDataSource(source);
            UserInfoDao users = Mockito.mock(UserInfoDao.class);
            Mockito.doAnswer(invocation -> {
                UserInfo user = invocation.getArgument(0);
                user.setUserCode("U001");
                return null;
            }).when(users).saveUserInfo(Mockito.any(UserInfo.class));

            TenantUserDirectory directory = new TenantUserDirectory();
            directory.setTopUnit("ldap-tenant");
            directory.setDefaultRank("YG");
            directory.setDefaultStation("PT");
            JSONObject config = new JSONObject();
            config.put("userUnitField", userUnitField);
            config.put("userFieldMap", Map.of("loginName", "sAMAccountName", "userName", "cn"));
            directory.setExtProps(config);
            UnitInfo group = new UnitInfo();
            group.setUnitCode("ldap-department");
            group.setTopUnit(directory.getTopUnit());
            group.setUnitStatus("T");
            UnitInfoDao units = Mockito.mock(UnitInfoDao.class);
            Mockito.when(units.getUnitByWord(directory.getTopUnit(), "CN=department"))
                    .thenReturn(group);

            LdapUserManagerImpl manager = new LdapUserManagerImpl();
            ReflectionTestUtils.setField(manager, "userInfoDao", users);
            ReflectionTestUtils.setField(manager, "unitInfoDao", units);
            ReflectionTestUtils.setField(manager, "userUnitDao", userUnits);
            if (firstLogin) {
                Map<String, String> fields = Map.of("loginName", "ldap_user", "userName", "LDAP User",
                        "memberOf", hasGroup ? "CN=department;" : "");
                ReflectionTestUtils.invokeMethod(manager, "createUserFromLdap",
                        directory, fields, directory.getTopUnit(), new Date());
            } else {
                BasicAttributes attributes = new BasicAttributes();
                attributes.put("sAMAccountName", "ldap_user");
                attributes.put("cn", "LDAP User");
                if (hasGroup) {
                    attributes.put(userUnitField, "CN=department");
                }
                @SuppressWarnings("unchecked")
                NamingEnumeration<SearchResult> results = Mockito.mock(NamingEnumeration.class);
                Mockito.when(results.hasMoreElements()).thenReturn(true, false);
                LdapContext context = Mockito.mock(LdapContext.class);
                Mockito.when(context.search(Mockito.anyString(), Mockito.anyString(),
                        Mockito.any(SearchControls.class))).thenAnswer(invocation -> {
                    // LDAP 只返回 SearchControls 显式请求的属性，避免测试掩盖 memberOf 遗漏。
                    SearchControls controls = invocation.getArgument(2);
                    BasicAttributes returned = new BasicAttributes(true);
                    for (String attribute : controls.getReturningAttributes()) {
                        if (attributes.get(attribute) != null) {
                            returned.put(attributes.get(attribute));
                        }
                    }
                    Mockito.when(results.next()).thenReturn(new SearchResult("user", null, returned));
                    return results;
                });
                ReflectionTestUtils.invokeMethod(manager, "synchroniseUsers", context,
                        directory, directory.getTopUnit(), new Date(), Map.of("CN=department", group));
            }

            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from f_user_unit", Integer.class));
            Assertions.assertEquals(directory.getTopUnit(),
                    jdbc.queryForObject("select top_unit from f_user_unit", String.class));
            Assertions.assertEquals(hasGroup ? group.getUnitCode() : directory.getTopUnit(),
                    jdbc.queryForObject("select unit_code from f_user_unit", String.class));
            Assertions.assertTrue(userUnits.isInTenant(directory.getTopUnit(), "U001"));
            Assertions.assertFalse(userUnits.isInTenant("other-tenant", "U001"));
        } finally {
            source.destroy();
        }
    }
}
