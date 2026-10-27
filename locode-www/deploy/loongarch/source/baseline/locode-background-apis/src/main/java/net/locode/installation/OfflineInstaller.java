package net.locode.installation;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.TenantManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Date;
import java.util.List;
import java.util.Map;

/** A first installation is a deliberate separate process, never an automatic server startup side effect. */
public class OfflineInstaller {
    private static final Logger logger = LoggerFactory.getLogger(OfflineInstaller.class);
    private static final String JOURNAL = "f_installation_bootstrap";
    private final DataSource dataSource;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final ApplicationProperties application;
    private final OfflineInstallationProperties properties;
    private final PasswordEncoder passwordEncoder;
    private final UserInfoDao userInfoDao;
    private final TenantInfoDao tenantInfoDao;
    private final UnitInfoDao unitInfoDao;
    private final UserUnitDao userUnitDao;
    private final WorkGroupDao workGroupDao;
    private final TenantManager tenantManager;

    public OfflineInstaller(DataSource dataSource, PlatformTransactionManager transactionManager,
                            ApplicationProperties application, OfflineInstallationProperties properties,
                            PasswordEncoder passwordEncoder, UserInfoDao userInfoDao, TenantInfoDao tenantInfoDao,
                            UnitInfoDao unitInfoDao, UserUnitDao userUnitDao, WorkGroupDao workGroupDao,
                            TenantManager tenantManager) {
        this.dataSource = dataSource;
        this.jdbc = new JdbcTemplate(dataSource);
        this.transaction = new TransactionTemplate(transactionManager);
        this.application = application;
        this.properties = properties;
        this.passwordEncoder = passwordEncoder;
        this.userInfoDao = userInfoDao;
        this.tenantInfoDao = tenantInfoDao;
        this.unitInfoDao = unitInfoDao;
        this.userUnitDao = userUnitDao;
        this.workGroupDao = workGroupDao;
        this.tenantManager = tenantManager;
    }

    public void install() {
        properties.validate();
        if (!"BCrypt".equals(application.getApp().getPswEncryptType())) {
            throw new IllegalStateException("First install requires framework.app.psw-encrypt-type=BCrypt in bootstrap and server configuration");
        }
        if (application.getApp().getPswValidityPeriod() == null || application.getApp().getPswValidityPeriod() < 1) {
            throw new IllegalStateException("A positive framework.app.psw-validity-period is required");
        }
        try (Connection lockConnection = dataSource.getConnection()) {
            verifyDatabase(lockConnection);
            String database = lockConnection.getCatalog();
            String lock = "locode:first-install:" + java.util.UUID.nameUUIDFromBytes(
                    database.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            try (var statement = lockConnection.prepareStatement("SELECT GET_LOCK(?, 0)")) {
                statement.setString(1, lock);
                try (var result = statement.executeQuery()) {
                    if (!result.next() || result.getInt(1) != 1) throw new IllegalStateException("Another bootstrap process holds the database installation lock");
                }
            }
            try {
                installLocked(lockConnection, BootstrapSql.manifest());
            } finally {
                try (var statement = lockConnection.prepareStatement("SELECT RELEASE_LOCK(?)")) {
                    statement.setString(1, lock);
                    statement.execute();
                }
            }
        } catch (SQLException | IOException e) {
            // No JDBC SQL/parameters or credential JSON is attached to the public installation error.
            throw new IllegalStateException("Offline installation failed; inspect bootstrap journal stage and database diagnostics before retrying", e);
        }
    }

    private void installLocked(Connection connection, JSONObject manifest) throws SQLException, IOException {
        String baseline = manifest.getString("baselineId");
        List<String> tables = tables();
        boolean journalExists = tables.contains(JOURNAL);
        Map<String, Object> state = journalExists ? jdbc.queryForList("SELECT * FROM " + JOURNAL + " WHERE installation_key='first-install'")
                .stream().findFirst().orElse(null) : null;
        if (state == null && tables.stream().anyMatch(table -> !JOURNAL.equals(table))) {
            throw new IllegalStateException("First installation requires an empty dedicated database; existing tables will not be changed");
        }
        InstallationCredentials credentials = InstallationCredentials.loadOrCreate(Path.of(properties.getCredentialsFile()), baseline, properties);
        if (state != null) {
            if (!baseline.equals(state.get("BASELINE_ID")) || !credentials.get("installationId").equals(state.get("INSTALLATION_ID"))) {
                throw new IllegalStateException("Database installation receipt does not match this package and credential file");
            }
            String stage = (String) state.get("STAGE");
            if ("COMPLETE".equals(stage)) {
                verifySchema();
                logger.info("Installation was already completed; no users, credentials or tenant configuration were changed");
                return;
            }
            if (!"SCHEMA_READY".equals(stage)) {
                throw new IllegalStateException("Partial schema installation requires manual review of this dedicated new database; SQL will not be replayed automatically");
            }
        } else {
            jdbc.execute("CREATE TABLE IF NOT EXISTS " + JOURNAL + " (installation_key VARCHAR(32) NOT NULL PRIMARY KEY,"
                    + "INSTALLATION_ID CHAR(36) NOT NULL, BASELINE_ID VARCHAR(100) NOT NULL, STAGE VARCHAR(32) NOT NULL,"
                    + "LAST_SCRIPT VARCHAR(255) NULL, UPDATED_AT DATETIME NOT NULL) ENGINE=InnoDB");
            jdbc.update("INSERT INTO " + JOURNAL + " (installation_key,INSTALLATION_ID,BASELINE_ID,STAGE,UPDATED_AT) VALUES ('first-install',?,?, 'SCHEMA_RUNNING',NOW())",
                    credentials.get("installationId"), baseline);
            for (String script : manifest.getJSONArray("scripts").toJavaList(String.class)) {
                jdbc.update("UPDATE " + JOURNAL + " SET LAST_SCRIPT=?,UPDATED_AT=NOW() WHERE installation_key='first-install'", script);
                try {
                    BootstrapSql.execute(connection, script);
                } catch (SQLException | IOException | RuntimeException e) {
                    jdbc.update("UPDATE " + JOURNAL + " SET STAGE='SCHEMA_FAILED',UPDATED_AT=NOW() WHERE installation_key='first-install'");
                    throw e;
                }
            }
            verifySchema();
            jdbc.update("UPDATE " + JOURNAL + " SET STAGE='SCHEMA_READY',UPDATED_AT=NOW() WHERE installation_key='first-install'");
        }
        verifySchema();
        assertNoBusinessRows();
        // If the process fails here, every business row rolls back and SCHEMA_READY remains retryable.
        // The same private credentials file must be preserved; account passwords are never regenerated on retry.
        transaction.executeWithoutResult(status -> {
            createUser(credentials, "platform", "平台管理员");
            createSystemTenant(credentials.get("platformUserCode"));
            Connection transactionalConnection = DataSourceUtils.getConnection(dataSource);
            try {
                BootstrapSql.execute(transactionalConnection, manifest.getString("referenceData"));
            } catch (IOException | SQLException e) {
                throw new IllegalStateException("Reference seed failed; all first-install account changes will roll back", e);
            } finally {
                DataSourceUtils.releaseConnection(transactionalConnection, dataSource);
            }
            createUser(credentials, "tenant", properties.getTenantName() + "管理员");
            TenantInfo tenant = tenant(properties.getTenantCode(), properties.getTenantName(), credentials.get("tenantUserCode"),
                    properties.getTenantUseLimitDays(), false);
            tenant.setCreator(credentials.get("platformUserCode"));
            tenantManager.createTenant(tenant);
            verifyCreatedAccounts(credentials);
            jdbc.update("UPDATE " + JOURNAL + " SET STAGE='COMPLETE',UPDATED_AT=NOW() WHERE installation_key='first-install'");
        });
        logger.info("Offline installation complete. Retrieve generated credentials from the private mounted credential file; change both passwords after first login");
    }

    private void createUser(InstallationCredentials credentials, String kind, String name) {
        UserInfo user = new UserInfo();
        user.setUserCode(credentials.get(kind + "UserCode"));
        user.setLoginName(credentials.get(kind + "Login"));
        user.setUserName(name);
        user.setUserType("M");
        user.setUserStatus("T");
        user.setUserWord(("platform".equals(kind) ? "system" : properties.getTenantCode()) + ":" + user.getLoginName());
        user.setPwdExpiredTime(DatetimeOpt.addDays(new Date(), application.getApp().getPswValidityPeriod()));
        user.setUserPin(passwordEncoder.encodePassword(user, credentials.get(kind + "Password")));
        user.setCreator(credentials.get("platformUserCode"));
        user.setCreateTime(new Date());
        userInfoDao.saveUserInfo(user);
    }

    private TenantInfo tenant(String code, String name, String owner, int validityDays, boolean system) {
        TenantInfo tenant = new TenantInfo();
        tenant.setTopUnit(code);
        tenant.setTenantName(name);
        tenant.setTenantRoute(code);
        tenant.setOwnUser(owner);
        tenant.setTenantStatus("T");
        tenant.setCreateTime(new Date());
        tenant.setCreator(owner);
        tenant.setUseLimitTime(DatetimeOpt.addDays(new Date(), validityDays));
        tenant.setTenantFee(0L);
        tenant.setUserNumberLimit(system ? 1000000L : properties.getTenantUserNumberLimit());
        tenant.setUnitNumberLimit(system ? 1000000L : properties.getTenantUnitNumberLimit());
        tenant.setAppNumberLimit(system ? 1000000L : properties.getTenantAppNumberLimit());
        tenant.setServiceNumberLimit(system ? 1000000L : properties.getTenantServiceNumberLimit());
        tenant.setFileSpaceLimit(system ? Long.MAX_VALUE : properties.getTenantFileSpaceLimit());
        tenant.setDataSpaceLimit(system ? Long.MAX_VALUE : properties.getTenantDataSpaceLimit());
        return tenant;
    }

    /** Root system reference dictionaries come from the canonical seed; customer tenants use TenantManager. */
    private void createSystemTenant(String owner) {
        tenantInfoDao.saveNewObject(tenant("system", "乐扣平台", owner, 36500, true));
        UnitInfo unit = new UnitInfo();
        unit.setUnitCode("system");
        unit.setTopUnit("system");
        unit.setUnitName("乐扣平台");
        unit.setUnitWord("system");
        unit.setUnitType("A");
        unit.setUnitStatus("T");
        unit.setCreator(owner);
        unit.setCreateTime(new Date());
        unitInfoDao.saveNewUnitInfo(unit);
        UserUnit relation = new UserUnit();
        relation.setTopUnit("system");
        relation.setUnitCode("system");
        relation.setUserCode(owner);
        relation.setUserStation("PT");
        relation.setUserRank("YG");
        relation.setPostRank("A0");
        relation.setRelType("T");
        relation.setUserOrder(1L);
        userUnitDao.saveNewObject(relation);
        WorkGroup group = new WorkGroup();
        group.setTopUnit("system");
        group.setGroupId("system");
        group.setUserCode(owner);
        group.setRoleCode("tenantOwner");
        group.setCreator(owner);
        group.setCreateTime(new Date());
        group.setUserOrder(1);
        workGroupDao.saveNewObject(group);
    }

    private void verifyDatabase(Connection connection) throws SQLException {
        if (!"MySQL".equals(connection.getMetaData().getDatabaseProductName())
                || connection.getMetaData().getDatabaseMajorVersion() != 8 || connection.getCatalog() == null) {
            throw new IllegalStateException("This first-install manifest requires a dedicated MySQL 8 database");
        }
        try (var statement = connection.createStatement(); var result = statement.executeQuery("SELECT @@lower_case_table_names")) {
            if (!result.next() || result.getInt(1) != 1) {
                throw new IllegalStateException("MySQL must be initialized with lower_case_table_names=1; existing database files will not be converted");
            }
        }
    }

    private List<String> tables() {
        return jdbc.queryForList("SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'", String.class);
    }

    private void assertNoBusinessRows() {
        for (String table : tables()) {
            if (!JOURNAL.equals(table) && Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM `" + table.replace("`", "``") + "` LIMIT 1)", Boolean.class))) {
                throw new IllegalStateException("Schema-ready database contains existing data; bootstrap refuses to overwrite accounts or business data");
            }
        }
    }

    private void verifySchema() {
        for (String table : List.of("f_application_version_operation", "f_application_import_mapping", "f_operation_log", "f_call_api_log")) {
            if (!tables().contains(table)) throw new IllegalStateException("Required first-install schema table is missing: " + table);
        }
        for (String column : List.of("RELEASE_STATE", "FORMAT_VERSION", "PROJECT_IDENTITY", "OPERATION_ID")) {
            Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='f_application_version' AND COLUMN_NAME=?", Integer.class, column);
            if (count == null || count != 1) throw new IllegalStateException("Required version release schema column is missing: " + column);
        }
    }

    private void verifyCreatedAccounts(InstallationCredentials credentials) {
        requireCount("SELECT COUNT(*) FROM f_user_info", 2);
        requireCount("SELECT COUNT(*) FROM f_tenant_info", 2);
        requireCount("SELECT COUNT(*) FROM f_role_info WHERE ROLE_CODE IN ('anonymous','public')", 2);
        requireCount("SELECT COUNT(*) FROM f_file_library_info WHERE library_id='locode'", 1);
        requireCount("SELECT COUNT(*) FROM f_file_folder_info WHERE library_id='locode'", 5);
        for (String kind : List.of("platform", "tenant")) {
            String tenant = "platform".equals(kind) ? "system" : properties.getTenantCode();
            UserInfo user = userInfoDao.getUserByCode(credentials.get(kind + "UserCode"));
            if (user == null || !passwordEncoder.checkPassword(user, credentials.get(kind + "Password"))) {
                throw new IllegalStateException("Generated administrator password did not pass BCrypt read-back verification");
            }
            requireCount("SELECT COUNT(*) FROM f_work_group WHERE TOP_UNIT=? AND group_id=? AND user_code=? AND role_code='tenantOwner'",
                    1, tenant, tenant, user.getUserCode());
            requireCount("SELECT COUNT(*) FROM f_user_unit WHERE TOP_UNIT=? AND UNIT_CODE=? AND USER_CODE=?", 1, tenant, tenant, user.getUserCode());
            requireCount("SELECT COUNT(*) FROM f_unit_info WHERE TOP_UNIT=? AND UNIT_CODE=? AND UNIT_PATH=?", 1, tenant, tenant, "/" + tenant);
            requireCount("SELECT COUNT(*) FROM f_data_catalog WHERE TOP_UNIT=? AND CATALOG_CODE IN (?,?,?,?,?)", 5, tenant,
                    tenant + "-DT", tenant + "-RT", tenant + "-ST", tenant + "-PR", tenant + "-RL");
        }
    }

    private void requireCount(String sql, int expected, Object... parameters) {
        Integer count = jdbc.queryForObject(sql, Integer.class, parameters);
        if (count == null || count != expected) throw new IllegalStateException("First-install read-back assertion failed; business initialization will roll back");
    }
}
