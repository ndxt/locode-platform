package net.locode.platform.system.service.impl;

import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

class WorkGroupTestFixture {
    final DriverManagerDataSource data = new DriverManagerDataSource(
            "jdbc:h2:mem:group_policy_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000", "sa", "");
    final JdbcTemplate jdbc = new JdbcTemplate(data);
    final TransactionTemplate transaction = new TransactionTemplate(new DataSourceTransactionManager(data));
    final WorkGroupManagerImpl manager = new WorkGroupManagerImpl();
    final ApplicationInfoDao applications = new ApplicationInfoDao();
    final FileLibraryInfoDao libraries = new FileLibraryInfoDao();
    final WorkGroupDao groups = new WorkGroupDao();
    final UserUnitDao users = new UserUnitDao();
    final TenantInfoDao tenants = Mockito.mock(TenantInfoDao.class);

    WorkGroupTestFixture() {
        jdbc.execute("create table F_APPLICATION_INFO (APPLICATION_ID varchar(32) primary key, TOP_UNIT varchar(32), APP_STATUS varchar(1))");
        jdbc.execute("create table F_FILE_LIBRARY_INFO (LIBRARY_ID varchar(32) primary key, TOP_UNIT varchar(32), LIBRARY_TYPE varchar(1), IS_DELETED boolean)");
        jdbc.execute("create table F_WORK_GROUP (GROUP_ID varchar(32), USER_CODE varchar(32), TOP_UNIT varchar(32),"
                + " ROLE_CODE varchar(32), AUTH_PARAMS varchar(2000), USER_ORDER int, AUTH_DESC varchar(2000),"
                + " CREATOR varchar(32), CREATE_TIME timestamp, primary key(GROUP_ID,USER_CODE))");
        jdbc.execute("create table F_USER_INFO (USER_CODE varchar(32) primary key, USER_STATUS varchar(1))");
        jdbc.execute("create table F_UNIT_INFO (UNIT_CODE varchar(32) primary key, TOP_UNIT varchar(32), UNIT_STATUS varchar(1))");
        jdbc.execute("create table F_USER_UNIT (USER_UNIT_ID varchar(64) primary key, TOP_UNIT varchar(32), USER_CODE varchar(32), UNIT_CODE varchar(32))");
        jdbc.update("insert into F_APPLICATION_INFO values('app','tenant','T')");
        jdbc.update("insert into F_FILE_LIBRARY_INFO values('library','tenant','G',false)");
        jdbc.update("insert into F_FILE_LIBRARY_INFO values('workgroup','tenant','G',false)");
        jdbc.update("insert into F_UNIT_INFO values('unit','tenant','T')");
        for (String userCode : new String[]{"manager", "other", "member", "target", "outsider"}) {
            jdbc.update("insert into F_USER_INFO values(?,'T')", userCode);
            if (!"outsider".equals(userCode)) {
                jdbc.update("insert into F_USER_UNIT values(?,?,?,'unit')", userCode + "-unit", "tenant", userCode);
            }
        }
        applications.setDataSource(data);
        libraries.setDataSource(data);
        groups.setDataSource(data);
        users.setDataSource(data);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(manager, "workGroupDao", groups);
        ReflectionTestUtils.setField(manager, "userUnitDao", users);
        ReflectionTestUtils.setField(manager, "tenantInfoDao", tenants);
    }

    void seed(String groupId, String userCode, String role) {
        jdbc.update("insert into F_WORK_GROUP(GROUP_ID,USER_CODE,TOP_UNIT,ROLE_CODE) values(?,?,'tenant',?)", groupId, userCode, role);
    }

    WorkGroup member(String groupId, String userCode, String role) {
        WorkGroup member = new WorkGroup();
        member.setGroupId(groupId);
        member.setTopUnit("tenant");
        member.setUserCode(userCode);
        member.setRoleCode(role);
        return member;
    }

    UserInfo user(String userCode) {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        user.setUserStatus("T");
        return user;
    }
}
