package net.locode.platform.system.dao;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.UUID;

class UserInfoDaoTest {
    private SingleConnectionDataSource dataSource;
    private UserInfoDao dao;

    @BeforeEach
    void setUp() {
        dataSource = new SingleConnectionDataSource(
                "jdbc:h2:mem:user_email_" + UUID.randomUUID()
                        + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("create table f_user_info (user_code varchar(32) primary key, "
                + "login_name varchar(100), phone_number varchar(32), email_id varchar(120))");
        jdbc.update("insert into f_user_info (user_code, login_name, phone_number, email_id) "
                + "values (?, ?, ?, ?)", "U001", "ldap_user", "13800000000", "ldap@example.com");
        dao = new UserInfoDao();
        dao.setDataSource(dataSource);
    }

    @AfterEach
    void tearDown() {
        if (dataSource != null) {
            dataSource.destroy();
        }
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = " ")
    void newUserEmailCheckDetectsExistingEmail(String userCode) {
        Assertions.assertTrue(dao.isExistsEmailId(userCode, "ldap@example.com"));
        Assertions.assertFalse(dao.isExistsEmailId(userCode, "new@example.com"));
    }

    @Test
    void existingUserEmailCheckExcludesSelfButDetectsOtherUsers() {
        Assertions.assertFalse(dao.isExistsEmailId("U001", "ldap@example.com"));
        Assertions.assertTrue(dao.isExistsEmailId("U002", "ldap@example.com"));
        Assertions.assertFalse(dao.isExistsEmailId("U001", "new@example.com"));
    }

    @Test
    void combinedIdentityCheckMatchesEmailAlongsideOtherIdentifiers() {
        Assertions.assertEquals(1, dao.isAnyOneExist(null, null, null, "ldap@example.com"));
        Assertions.assertEquals(0, dao.isAnyOneExist(null, null, null, "new@example.com"));
        Assertions.assertEquals(1,
                dao.isAnyOneExist("U002", "another_user", "13900000000", "ldap@example.com"));
        Assertions.assertEquals(1,
                dao.isAnyOneExist("U001", "ldap_user", "13800000000", "ldap@example.com"));
    }
}
