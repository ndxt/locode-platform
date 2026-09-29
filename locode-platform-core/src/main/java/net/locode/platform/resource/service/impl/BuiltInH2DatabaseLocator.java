package net.locode.platform.resource.service.impl;

import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.resource.po.DataService;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.util.Locale;
import java.util.Objects;

/** 将平台内置 H2 数据库绑定到当前后端实例配置的文件数据库目录。 */
@Component
public class BuiltInH2DatabaseLocator {
    private static final Logger logger = LoggerFactory.getLogger(BuiltInH2DatabaseLocator.class);
    private static final String H2_FILE_URL_PREFIX = "jdbc:h2:file:";
    //更改为URLSafe字符
    private static final String BUILT_IN_H2_SUFFIX = "_H2";

    @Autowired
    private ApplicationProperties applicationProperties;

    /**
     * 内置 H2 资源保存在共享元数据中时可能携带创建机器的绝对路径。
     * 运行时始终以当前实例的 file-db-dir 为准，普通 H2 数据源保持用户配置不变。
     */
    public DataService resolveRuntimeLocation(DataService dataService) {
        return resolveRuntimeLocation(dataService, getConfiguredFileDbDir());
    }

    static DataService resolveRuntimeLocation(DataService dataService, String fileDbDir) {
        if (!isBuiltInFileDatabase(dataService)) {
            return dataService;
        }
        if (StringUtils.isBlank(fileDbDir)) {
            return dataService;
        }
        String serviceId = dataService.getServiceId();
        String applicationId = serviceId.substring(0, serviceId.length() - BUILT_IN_H2_SUFFIX.length());
        String resolvedUrl = buildDatabaseUrl(fileDbDir, applicationId)
            + extractConnectionOptions(dataService.getServiceUrl());
        if (!Objects.equals(resolvedUrl, dataService.getServiceUrl())) {
            logger.info("内置 H2 数据库 [{}] 已从持久化路径重定位到当前实例目录。", serviceId);
            dataService.setServiceUrl(resolvedUrl);
        }
        return dataService;
    }

    public String buildDatabaseUrl(String applicationId) {
        String fileDbDir = getConfiguredFileDbDir();
        if (StringUtils.isBlank(fileDbDir)) {
            return null;
        }
        return buildDatabaseUrl(fileDbDir, applicationId);
    }

    static String buildDatabaseUrl(String fileDbDir, String applicationId) {
        if (StringUtils.isBlank(fileDbDir)) {
            throw new IllegalArgumentException("文件数据库目录不能为空");
        }
        if (StringUtils.isBlank(applicationId)
            || applicationId.contains("/")
            || applicationId.contains("\\")
            || ".".equals(applicationId)
            || "..".equals(applicationId)) {
            throw new IllegalArgumentException("应用ID不能包含路径分隔符");
        }
        Path h2Directory = Path.of(fileDbDir).toAbsolutePath().normalize().resolve("h2");
        Path databasePath = h2Directory.resolve(applicationId).normalize();
        if (!Objects.equals(databasePath.getParent(), h2Directory)) {
            throw new IllegalArgumentException("应用ID不能超出文件数据库目录");
        }
        return H2_FILE_URL_PREFIX + databasePath.toString().replace('\\', '/');
    }

    private String getConfiguredFileDbDir() {
        return applicationProperties.getApp() == null
            ? null
            : applicationProperties.getApp().getFileDbDir();
    }

    private static boolean isBuiltInFileDatabase(DataService dataService) {
        if (dataService == null
            || StringUtils.isBlank(dataService.getServiceId())
            || StringUtils.isBlank(dataService.getServiceUrl())) {
            return false;
        }
        return dataService.getServiceId().endsWith(BUILT_IN_H2_SUFFIX)
            && dataService.getServiceUrl().toLowerCase(Locale.ROOT).startsWith(H2_FILE_URL_PREFIX);
    }

    private static String extractConnectionOptions(String serviceUrl) {
        int optionsIndex = serviceUrl.indexOf(';', H2_FILE_URL_PREFIX.length());
        return optionsIndex < 0 ? "" : serviceUrl.substring(optionsIndex);
    }
}
