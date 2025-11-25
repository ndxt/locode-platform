package net.locode.platform.framework.logbook;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;

import java.util.List;
import java.util.Map;

/**
 * 操作日志持久化接口，可以单独写入一个日志，和批量写入一个数组
 * @author codefan@sina.com
 * date 2025年9月23日
 * @version AI-2.0
 */
//默认不支持日志的查询操作
public interface OperationLogWriter {

    void save(OperationLog optLog);

    void save(List<OperationLog> optLogs);

    List<OperationLog>  listOptLog(String moduleId, Map<String, Object> filterMap, int startPos, int maxRows);

    int countOptLog(String moduleId, Map<String, Object> filter);

    OperationLog getOptLogById(String logId);

    JSONArray listOptLogsAsJson(String[] fields, Map<String, Object> filterMap, PageDesc pageDesc);

    void deleteOptLogById(String logId);

    /**
     * 清理此日期之前的日志信息
     * @param topUnit 只能在某个租户下删除
     * @param beginDate 起始时间
     * @return 数据条数
     */
    int deleteByTime(String topUnit, String beginDate);

    void deleteMany(String[] logIds);
}
