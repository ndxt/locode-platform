package net.locode.platform.file.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

@Data
@ConfigurationProperties(prefix = BackupProperties.PREFIX)
public class BackupProperties {

    public static final String PREFIX = "backup";

    /**
     * 继续执行已有备份任务时使用的备份ID。
     */
    private String backupId;

    /**
     * 新建备份任务时的目标目录。
     */
    private String destPath;

    private String applicationId;
    private String beginTime;
    private String endTime;

    /**
     * 每次从数据库读取并处理的文件数量。
     */
    private int batchSize = 300;
}
