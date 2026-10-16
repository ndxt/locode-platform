package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;

import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * API 调用日志存储接口：EsCallApiLogStore（默认，写 Elasticsearch）与
 * DbCallApiLogDao（framework.elastic-search.enabled=false，写本库 f_call_api_log 表）
 * 的统一契约，由 CallApiLogManagerImpl 按接口注入。
 *
 * @author codefan@sina.com
 */
public interface CallApiLogStore {

    /**
     * 批量写入日志主记录
     * @param callApiLogs 日志列表
     */
    void saveLogs(List<CallApiLog> callApiLogs);

    /**
     * 批量写入日志明细（与主记录关联，超 100 条保留前 90 + 后 10）
     * @param callApiLogs 日志列表
     */
    void saveLogDetails(List<CallApiLog> callApiLogs);

    /**
     * @param logId 日志ID
     * @return 日志主记录，不存在返回 null
     */
    CallApiLog getLog(String logId);

    /**
     * @param logId 日志ID
     * @return 日志明细列表，无明细返回 null
     */
    List<CallApiLogDetail> listLogDetails(String logId);

    /**
     * @param logId 日志ID
     * @return 主记录 + 明细，不存在返回 null
     */
    CallApiLog getLogWithDetail(String logId);

    /**
     * 按主键删除日志（含明细）
     * @param logId 日志ID
     */
    void deleteLogById(String logId);

    /**
     * 按属性过滤分页查询日志（支持 runBeginTime/runDuringTime 等区间键、query 全文词、orderBy 排序键）
     * @param param 过滤参数
     * @param pageDesc 分页信息（会写入 totalRows）
     * @return 日志列表，无匹配返回空列表
     */
    List<Map<String, Object>> listLogsByProperties(Map<String, Object> param, PageDesc pageDesc);

    /**
     * 按维度统计时间桶的成败条数（≥5 天按天聚合，否则按小时聚合）
     * @param statType 统计维度：topUnit/application/module，其它值按 optApiId
     * @param typeId 维度值
     * @param startDate 开始时间
     * @param endDate 结束时间
     * @return 每桶 {runBeginTime, errorPieces, successPieces}
     */
    JSONArray statApiCallSum(String statType, String typeId, Date startDate, Date endDate);

    /**
     * 按天统计应用的调用次数
     * @param applicationId 应用ID
     * @param startDate 开始时间
     * @param endDate 结束时间
     * @return 每天一桶 {runBeginTime, callSum}
     */
    JSONArray statCallSumByOs(String applicationId, Date startDate, Date endDate);

    /**
     * 统计应用内调用次数最多的接口
     * @param applicationId 应用ID
     * @param countType all 全部 / failed 仅失败（errorPieces&gt;0）
     * @param topSize 返回条数
     * @param startDate 开始时间
     * @param endDate 结束时间
     * @return 每接口 {optApiId, callSum}
     */
    JSONArray statTopTask(String applicationId, String countType, int topSize, Date startDate, Date endDate);

    /**
     * 统计接口的平均响应时间与成功率（整体统计）
     * @param optApiId 接口ID
     * @param startDate 开始时间
     * @param endDate 结束时间
     * @return {avgResponseTime, successRate, totalCount}
     */
    JSONObject statApiEfficiency(String optApiId, Date startDate, Date endDate);
}
