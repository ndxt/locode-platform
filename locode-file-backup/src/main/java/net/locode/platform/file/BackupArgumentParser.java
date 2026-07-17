package net.locode.platform.file;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringRegularOpt;
import net.locode.platform.file.po.FileBackupInfo;
import org.apache.commons.lang3.StringUtils;

import java.io.File;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;

/**
 * 解析备份命令行参数。
 *
 * <p>兼容原有的 key=value 参数格式，同时支持 Spring Boot 常见的
 * --key=value 写法。</p>
 */
public final class BackupArgumentParser {

    private BackupArgumentParser() {
    }

    public static FileBackupInfo parse(String[] args) {
        return mapToBackup(parseArgs(args));
    }

    public static boolean isHelpRequested(String[] args) {
        if (args == null) {
            return false;
        }
        for (String arg : args) {
            if ("-h".equals(arg) || "--help".equals(arg) || "help".equals(arg)) {
                return true;
            }
        }
        return false;
    }

    public static boolean hasBackupTarget(FileBackupInfo backupInfo) {
        return backupInfo != null
                && (StringUtils.isNotBlank(backupInfo.getBackupId())
                || StringUtils.isNotBlank(backupInfo.getDestPath()));
    }

    private static Map<String, String> parseArgs(String[] args) {
        Map<String, String> argMap = new HashMap<>();
        if (args == null) {
            return argMap;
        }

        String key = "noname";
        boolean getValue = false;
        for (String arg : args) {
            String value = StringRegularOpt.trimString(arg);
            if (getValue) {
                argMap.put(key, value);
                key = "noname";
                getValue = false;
                continue;
            }
            if ("=".equals(value)) {
                getValue = true;
                continue;
            }
            if (!"noname".equals(key)) {
                argMap.put(key, "true");
            }
            int position = value.indexOf('=');
            if (position > 0) {
                key = StringRegularOpt.trimString(value.substring(0, position));
                argMap.put(key, StringRegularOpt.trimString(value.substring(position + 1)));
                key = "noname";
            } else {
                key = value;
            }
        }
        if (!"noname".equals(key)) {
            argMap.put(key, "true");
        }
        return argMap;
    }

    private static FileBackupInfo mapToBackup(Map<String, String> args) {
        FileBackupInfo info = new FileBackupInfo();
        info.setBackupId(getArgument(args, "backupId"));
        info.setApplicationId(getArgument(args, "applicationId"));

        String destPath = getArgument(args, "destPath");
        if (StringUtils.isNotBlank(destPath)) {
            if (!destPath.endsWith("/") && !destPath.endsWith("\\")) {
                destPath = destPath + File.separatorChar;
            }
            info.setDestPath(destPath);
        }

        String beginTime = getArgument(args, "beginTime");
        if (StringUtils.isNotBlank(beginTime)) {
            Date date = parseDate(beginTime, "beginTime");
            info.setBeginTime(DatetimeOpt.truncateToDay(date));
        }

        String endTime = getArgument(args, "endTime");
        if (StringUtils.isNotBlank(endTime)) {
            Date date = parseDate(endTime, "endTime");
            info.setEndTime(DatetimeOpt.addDays(DatetimeOpt.truncateToDay(date), 1));
        }
        return info;
    }

    private static String getArgument(Map<String, String> args, String argumentName) {
        String kebabName = toKebabCase(argumentName);
        String[] candidateNames = {
                argumentName,
                kebabName,
                "--" + argumentName,
                "--" + kebabName
        };
        for (String candidateName : candidateNames) {
            String value = args.get(candidateName);
            if (StringUtils.isNotBlank(value) && !"true".equalsIgnoreCase(value)) {
                return value;
            }
        }
        return null;
    }

    private static String toKebabCase(String value) {
        StringBuilder result = new StringBuilder(value.length() + 4);
        for (char character : value.toCharArray()) {
            if (Character.isUpperCase(character)) {
                result.append('-').append(Character.toLowerCase(character));
            } else {
                result.append(character);
            }
        }
        return result.toString();
    }

    private static Date parseDate(String value, String argumentName) {
        Date date = DatetimeOpt.smartPraseDate(value);
        if (date == null) {
            throw new IllegalArgumentException("无法解析参数 " + argumentName + " 的日期：" + value);
        }
        return date;
    }
}
