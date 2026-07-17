package net.locode.platform.file.config;

import com.centit.support.database.metadata.JdbcMetadata;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.DatabaseAccess;
import com.centit.support.database.utils.QueryLogUtils;
import com.centit.support.security.SecurityOptUtils;
import com.zaxxer.hikari.HikariDataSource;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.File;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

@Data
@Configuration
@ConfigurationProperties(DatabaseConfig.PREFIX)
public class DatabaseConfig {

    public static final String PREFIX = "framework";

    private AppConfig app = new AppConfig();
    private JdbcConfig jdbc = new JdbcConfig();

    @Bean(destroyMethod = "close")
    public HikariDataSource dataSource() {
        JdbcConfig config = getJdbc();
        getFileRootPath();
        if (StringUtils.isBlank(config.getDriver())) {
            throw new IllegalStateException("未配置数据库驱动：framework.jdbc.driver");
        }
        if (StringUtils.isBlank(config.getUrl())) {
            throw new IllegalStateException("未配置数据库地址：framework.jdbc.url");
        }

        HikariDataSource ds = new HikariDataSource();
        //失败时是否进行重试连接    true:不进行重试   false：进行重试    设置为false时达蒙数据库会出现问题（会导致达蒙连接撑爆挂掉）
        ds.setDriverClassName(config.getDriver());
        ds.setUsername(SecurityOptUtils.decodeSecurityString(config.getUsername()));
        ds.setPassword(SecurityOptUtils.decodeSecurityString(config.getPassword()));
        ds.setJdbcUrl(config.getUrl());
        ds.setMaxLifetime(config.getMaxLifetime());
        ds.setMaximumPoolSize(config.getMaximumPoolSize());
        ds.setConnectionTimeout(config.getConnectionTimeout());
        ds.setMinimumIdle(config.getMinimumIdle());
        ds.setIdleTimeout(config.getIdleTimeout());
        ds.setValidationTimeout(config.getValidationTimeout());
        ds.setLeakDetectionThreshold(config.getLeakDetectionThreshold());
        ds.setPoolName(config.getPoolName());
        ds.setAutoCommit(true);

        DBType dbType = DBType.mapDBType(config.getUrl());
        String validationQuery = config.getConnectionTestQuery();
        if (StringUtils.isBlank(validationQuery)) {
            validationQuery = config.getValidationQuery();
        }
        if (StringUtils.isBlank(validationQuery)) {
            validationQuery = DBType.getDBValidationQuery(dbType);
        }
        if (StringUtils.isNotBlank(validationQuery)) {
            ds.setConnectionTestQuery(validationQuery);
        }
        if (config.isShowSql()) {
            QueryLogUtils.setJdbcShowSql(true);
        }
        return ds;
    }

    public String getFileRootPath() {
        String fileRootPath = app.getFileDir();
        if (StringUtils.isBlank(fileRootPath)) {
            throw new IllegalStateException("未配置文件存储根目录：framework.app.file-dir");
        }
        if (!fileRootPath.endsWith("/") && !fileRootPath.endsWith("\\")) {
            fileRootPath = fileRootPath + File.separatorChar;
        }
        return fileRootPath;
    }

    @Data
    public static class AppConfig {
        private String fileDir;
    }

    @Data
    public static class JdbcConfig {
        private String driver;
        private String url;
        private String username;
        private String password;
        private String validationQuery;
        private int maximumPoolSize = 20;
        private int minimumIdle = 5;
        private long maxLifetime = 1200000;
        private long idleTimeout = 600000;
        private long connectionTimeout = 30000;
        private long validationTimeout = 5000;
        private String connectionTestQuery;
        private String poolName = "HikariPool-locode-file-backup";
        private long leakDetectionThreshold;
        private boolean showSql;
    }

    public static Integer checkBackupTables(Connection dbc) throws SQLException {
        JdbcMetadata metadata = new JdbcMetadata();
        metadata.setDBConfig(dbc);
        SimpleTableInfo tab = metadata.getTableMetadata("FILE_BACKUP_INFO");
        if(tab==null){
            List<String> createTableSqls = new ArrayList<>(16);
            DBType dbType = DBType.mapDBType(dbc);
            switch (dbType){
                case DM:
                case Oracle:
                case KingBase:
                case GBase:
                case Oscar:
                    createTableSqls.add("""
                            create table FILE_BACKUP_INFO (
                              BACKUP_ID varchar2(32) not null,
                              APPLICATION_ID varchar2(32),
                              DEST_PATH varchar2(300),
                              BEGIN_TIME Date,
                              END_TIME Date,
                              CREATE_TIME Date,
                              COMPLETE_TIME Date,
                              FILE_COUNT number(12),
                              SUCCESS_COUNT number(12),
                              ERROR_COUNT number(12),
                              constraint PK_FILE_BACKUP_INFO primary key (BACKUP_ID))""");
                    createTableSqls.add("""
                            create table FILE_BACKUP_LIST (
                              BACKUP_ID varchar2(32) not null,
                              FILE_ID varchar2(32) not null,
                              BACKUP_STATUS varchar2(1),
                              constraint PK_FILE_BACKUP_LIST primary key (BACKUP_ID, FILE_ID))""");
                    break;
                case DB2:
                case PostgreSql:
                    createTableSqls.add("""
                            create table FILE_BACKUP_INFO (
                              BACKUP_ID varchar(32) not null,
                              APPLICATION_ID varchar(32),
                              DEST_PATH varchar(300),
                              BEGIN_TIME Date,
                              END_TIME Date,
                              CREATE_TIME Date,
                              COMPLETE_TIME Date,
                              FILE_COUNT integer,
                              SUCCESS_COUNT INTEGER,
                              ERROR_COUNT INTEGER,
                              constraint PK_FILE_BACKUP_INFO primary key (BACKUP_ID))""");
                    createTableSqls.add("""
                            create table FILE_BACKUP_LIST (
                              BACKUP_ID varchar(32) not null,
                              FILE_ID varchar(32) not null,
                              BACKUP_STATUS varchar(1),
                              constraint PK_FILE_BACKUP_LIST primary key (BACKUP_ID, FILE_ID))""");
                        break;
                case MySql:
                default:
                    createTableSqls.add("""
                            create table FILE_BACKUP_INFO (
                              BACKUP_ID varchar(32) not null comment '备份ID',
                              APPLICATION_ID varchar(32) comment '应用系统',
                              DEST_PATH varchar(300) comment '目标地址',
                              BEGIN_TIME Date comment '数据开始时间',
                              END_TIME Date comment '数据结束时间',
                              CREATE_TIME Date comment '任务创建时间',
                              COMPLETE_TIME Date comment '任务完成时间',
                              FILE_COUNT INT comment '备份文件数',
                              SUCCESS_COUNT INT comment '成功备份数量',
                              ERROR_COUNT INT comment '备份失败数量',
                              primary key (BACKUP_ID))""");
                    createTableSqls.add("""
                            create table FILE_BACKUP_LIST (
                              BACKUP_ID varchar(32) not null comment '备份ID',
                              FILE_ID varchar(32) not null comment '文件ID',
                              BACKUP_STATUS varchar(1) comment '状态',
                              primary key (BACKUP_ID, FILE_ID))""");
                    break;
            }
            for(String sql : createTableSqls){
                DatabaseAccess.doExecuteSql(dbc, sql);
            }
            return 1;
        }
        return 0;
    }
}
