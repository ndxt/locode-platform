package net.locode.platform.dde.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;

import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * create by scaffold
 * <p/>
 * TaskLog,TaskDetailLog,TaskErrorData 的关系。
 * tasklog：任务日志
 * 每个交换任务的一次运行 会在tasklog中插入一条记录
 * 每个导入任务的会在tasklog中插入一条记录
 * 每个webService接收一条数据会插入一条记录，由于WebService不是定时任务，所以taskID为固定的值 2
 * TaskDetailLog ： 任务日志明细
 * 每个交换任务的一个对应关系会在     TaskDetailLog 插入一条记录
 * 每个导入任务的一个表的操作 会在 TaskDetailLog 插入一条记录
 * 每个webService接收数据的一个操作 会在 TaskDetailLog 插入一条记录
 * <p/>
 * 人工运行或者测试对用关系，或则导出操作是 也会插入一条记录，这是因为没有对应的taskID 所已经taskID的默认值社会自为1
 * TaskErrorData ：操作错误是数据信息
 * 每个交换操作错误时的数据记录
 * 导入数据操作时的数据记录
 * webService接收数据操作时的数据记录
 *
 * @author codefan@hotmail.com
 */
public interface CallApiLogManager {

    CallApiLog getLogWithDetail(String logId);

    List<CallApiLogDetail> listLogDetails(String logId);

    List<Map<String, Object>> listOptLogs(Map<String, Object> param, PageDesc pageDesc);

    /**
     * 按执行关联ID（runId）查询日志。异步调用返回的 runId 即此值；
     * 同一 runId 在关联方复用（工作流 correlationId、定时作业重试）时可能对应多条日志。
     * 注意：日志在执行结束后才写入 ES，异步任务执行中查询返回空列表。
     * @param runId 执行关联ID
     * @return 日志列表（最多50条，按时间倒序），无匹配时返回空列表
     */
    List<Map<String, Object>> listLogByRunId(String runId);

    void deleteApiLogById(String logId);

    JSONArray statApiCallSumByApi(String optApiId, Date startDate, Date endDate);

    JSONArray statApiCallSumByApplication(String applicationId, Date startDate, Date endDate);

    JSONArray statApiCallSumByTopUnit(String topUnit, Date startDate, Date endDate);

    // 添加新的统计方法，用于统计特定optId的响应时间和成功率
    JSONObject statApiEfficiency(String optApiId, Date startDate, Date endDate);

    void saveApiLog(CallApiLog callApiLog, int logLevel);

    JSONObject statApplicationInfo(String applicationId);

    JSONArray statTopActive(String applicationId, int topSize, Date startDate, Date endDate);

    JSONArray statTopFailed(String applicationId, int topSize, Date startDate, Date endDate);
}
