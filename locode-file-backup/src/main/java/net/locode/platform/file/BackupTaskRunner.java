package net.locode.platform.file;

import net.locode.platform.file.config.BackupProperties;
import net.locode.platform.file.po.FileBackupInfo;
import net.locode.platform.file.service.BackupServiceImpl;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

@Component
public class BackupTaskRunner implements ApplicationRunner, ExitCodeGenerator {

    private static final Logger logger = LoggerFactory.getLogger(BackupTaskRunner.class);
    private static final int EXIT_SUCCESS = 0;
    private static final int EXIT_TASK_ERROR = 1;
    private static final int EXIT_ARGUMENT_ERROR = 2;

    private final BackupServiceImpl backupService;
    private final BackupProperties backupProperties;
    private int exitCode = EXIT_SUCCESS;

    public BackupTaskRunner(@Lazy BackupServiceImpl backupService,
                            BackupProperties backupProperties) {
        this.backupService = backupService;
        this.backupProperties = backupProperties;
    }

    @Override
    public void run(ApplicationArguments args) {
        String[] sourceArgs = args.getSourceArgs();
        if (BackupArgumentParser.isHelpRequested(sourceArgs)) {
            writeUsage();
            return;
        }

        try {
            FileBackupInfo backupInfo = BackupArgumentParser.parse(backupProperties, sourceArgs);
            if (!BackupArgumentParser.hasBackupTarget(backupInfo)) {
                writeUsage();
                exitCode = EXIT_ARGUMENT_ERROR;
                return;
            }
            int batchSize = BackupArgumentParser.resolveBatchSize(backupProperties, sourceArgs);
            if (batchSize <= 0) {
                throw new IllegalArgumentException("batchSize 必须是正整数：" + batchSize);
            }
            executeBackup(backupInfo, batchSize);
        } catch (IllegalArgumentException e) {
            logger.error("备份参数错误：{}", e.getMessage());
            writeUsage();
            exitCode = EXIT_ARGUMENT_ERROR;
        } catch (Exception e) {
            logger.error("备份任务执行失败", e);
            exitCode = EXIT_TASK_ERROR;
        }
    }

    private void executeBackup(FileBackupInfo backupInfo, int batchSize) {
        logger.info("正在准备备份，创建备份列表，可能需要几分钟，请耐心等待......");
        backupService.init();
        backupInfo = backupService.createFileBackupList(backupInfo);

        int fileCount = count(backupInfo.getFileCount());
        int successCount = count(backupInfo.getSuccessCount());
        int errorCount = count(backupInfo.getErrorCount());
        if (fileCount <= successCount + errorCount) {
            logger.info("没有需要备份的文件，共{}个文件，已成功{}个，失败{}个。",
                    fileCount, successCount, errorCount);
            exitCode = errorCount > 0 ? EXIT_TASK_ERROR : EXIT_SUCCESS;
            return;
        }

        logger.info("开始备份，当前备份ID（backupId）为{}，共需要备份{}个文件",
                backupInfo.getBackupId(), fileCount);
        int fileBatchCount;
        do {
            fileBatchCount = backupService.doBackup(backupInfo, batchSize);
            successCount = count(backupInfo.getSuccessCount());
            errorCount = count(backupInfo.getErrorCount());
            logger.info("当前备份ID（backupId）为{}，备份进度：成功{}，失败{}，剩余{}",
                    backupInfo.getBackupId(), successCount, errorCount,
                    fileCount - successCount - errorCount);
        } while (fileBatchCount == batchSize);

        logger.info("备份完成，当前备份ID（backupId）为{}，备份成功{}个，失败{}个。",
                backupInfo.getBackupId(), successCount, errorCount);
        exitCode = errorCount > 0 ? EXIT_TASK_ERROR : EXIT_SUCCESS;
    }

    private void writeUsage() {
        logger.info("用法：java -jar backup.jar backupId=<backupId> destPath=<destPath> "
                + "applicationId=<applicationId> beginTime=<beginTime> endTime=<endTime>");
        logger.info("也支持 Spring Boot 参数格式：--backup-id=<backupId> --dest-path=<destPath> "
                + "--application-id=<applicationId> --begin-time=<beginTime> --end-time=<endTime>");
        logger.info("配置文件：--spring.config.additional-location=file:/path/to/application.yaml");
        logger.info("配置文件参数前缀：backup");
        logger.info("backupId：备份ID，继续上次没有完成的备份");
        logger.info("destPath：备份目标目录，新建备份任务时必填");
        logger.info("applicationId：应用ID，备份指定应用的附件");
        logger.info("beginTime：新增附件的时间，从指定时间开始备份");
        logger.info("endTime：新增附件的时间，备份指定时间前的文件");
    }

    private int count(Integer value) {
        return value == null ? 0 : value;
    }

    @Override
    public int getExitCode() {
        return exitCode;
    }
}
