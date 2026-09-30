package net.locode.platform.resource.service.impl;

import net.locode.platform.config.ApplicationProperties;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.util.Objects;

/** 创建内置 H2 时生成文件地址；已有资源直接使用持久化的连接配置。 */
@Component
public class BuiltInH2DatabaseLocator {
    private static final String H2_FILE_URL_PREFIX = "jdbc:h2:file:";

    @Autowired
    private ApplicationProperties applicationProperties;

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

}
