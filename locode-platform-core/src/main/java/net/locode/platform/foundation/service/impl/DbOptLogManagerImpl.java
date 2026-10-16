package net.locode.platform.foundation.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import net.locode.platform.foundation.dao.OperationLogDao;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogWriter;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 操作日志的本库实现（framework.elastic-search.enabled=false 时装配，
 * bean 名与 EsOptLogManagerImpl 相同，@Qualifier("optLogManager") 注入方无感切换）。
 *
 * 查询语义与 ES 版对齐：过滤字段走同一份白名单；keyWord/optContent/newValue/oldValue
 * 的三字段 multiMatch 翻译为同组 OR LIKE；optTime 统一转 epoch 毫秒比较。
 * 与 ES 版的有意差异：无 search_after 游标（controller 兼容空值）；多值过滤真正走 IN；
 * 删除幂等（0 行不抛异常）。
 *
 * @author codefan@sina.com
 */
@Service("optLogManager")
@ConditionalOnProperty(prefix = "framework.elastic-search", name = "enabled", havingValue = "false")
public class DbOptLogManagerImpl implements OperationLogWriter {

    public static final Logger logger = LoggerFactory.getLogger(DbOptLogManagerImpl.class);

    /** 与 ES 版 buildQueryPiece 相同的过滤字段白名单。 */
    private static final Set<String> FILTER_FIELDS = Set.of("optTime", "topUnit", "optTag", "userCode",
        "unitCode", "optMethod", "applicationId", "moduleId", "logLevel", "loginIp", "correlationId", "logId");
    /** ES 版 multiMatch 的三个文本字段。 */
    private static final String[] TEXT_SEARCH_FIELDS = {"optContent", "newValue", "oldValue"};
    /** 请求侧的游标/分页控制键，不作为过滤条件。 */
    private static final Set<String> CONTROL_KEYS = Set.of(
        "searchAfter", "nextSearchAfter", "pageNo", "pageSize");

    /** 与 ES 版一致沿用 max-result-window 键控制深分页窗口。 */
    @Value("${framework.elastic-search.max-result-window:10000}")
    private int maxResultWindow = 10_000;

    @Autowired
    private OperationLogDao operationLogDao;

    @Override
    public void save(OperationLog operationLog) {
        operationLog.setLogId(UuidOpt.getUuidAsString32());
        operationLogDao.saveNewObject(operationLog);
    }

    @Override
    public void save(List<OperationLog> optLogs) {
        if (optLogs == null || optLogs.isEmpty()) {
            return;
        }
        // 单条失败只丢该条：写日志链路（OperationLogCenter 定时器）本身按批 catch，
        // 逐条隔离与 ES 版整批抛出的最终效果等价，且少丢数据。
        for (OperationLog optLog : optLogs) {
            try {
                optLog.setLogId(UuidOpt.getUuidAsString32());
                operationLogDao.saveNewObject(optLog);
            } catch (Exception e) {
                logger.error("写入操作日志失败：{}", e.getMessage());
            }
        }
    }

    @Override
    public List<OperationLog> listOptLog(String topUnit, Map<String, Object> filterMap, int startPos, int maxRows) {
        validatePagination(startPos, maxRows);
        Map<String, Object> processed = buildDbFilter(topUnit, filterMap);
        // startPos 与 ES esSearch 一致为页码，BaseDaoImpl 的 startPos 是行偏移；
        // 深分页溢出场景已被 validatePagination 的窗口校验拦截。
        int offset = Math.max(startPos - 1, 0) * maxRows;
        return operationLogDao.listObjectsByProperties(processed, offset, maxRows);
    }

    /*
     * 查询日志数量
     */
    @Override
    public int countOptLog(String topUnit, Map<String, Object> filter) {
        try {
            PageDesc pageDesc = new PageDesc(1, 1);
            operationLogDao.listObjectsByPropertiesAsJson(buildDbFilter(topUnit, filter), pageDesc);
            return pageDesc.getTotalRows();
        } catch (Exception e) {
            logger.error("统计数量异常,异常信息：" + e.getMessage());
            return 0;
        }
    }

    @Override
    public OperationLog getOptLogById(String logId) {
        return operationLogDao.getObjectById(logId);
    }

    @Override
    public void deleteOptLogById(String logId) {
        operationLogDao.deleteObjectById(logId);
    }

    @Override
    public void deleteMany(String[] logIds) {
        if (logIds != null) {
            for (String logId : logIds) {
                operationLogDao.deleteObjectById(logId);
            }
        }
    }

    @Override
    public JSONArray listOptLogsAsJson(String[] fields, Map<String, Object> filterMap, PageDesc pageDesc) {
        if (filterMap == null) {
            filterMap = new LinkedHashMap<>();
        }
        try {
            // 游标键与本页页码校验行为对齐 ES 版；fields 参数 ES 版本就未使用，这里同样忽略。
            filterMap.keySet().removeAll(CONTROL_KEYS);
            int pageSize = pageDesc.getPageSize();
            if (pageSize > 0) {
                if (pageSize > maxResultWindow) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.es_page_size_window_exceeded", maxResultWindow));
                }
                int pageNo = pageDesc.getPageNo();
                if (pageNo < 1) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.page_no_positive"));
                }
                long from = (long) (pageNo - 1) * pageSize;
                if (from + pageSize > maxResultWindow) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.es_page_too_deep"));
                }
            }

            Map<String, Object> processed = buildDbFilter(null, filterMap);
            JSONArray rows = operationLogDao.listObjectsByPropertiesAsJson(processed, pageDesc);

            JSONArray result = new JSONArray();
            String topUnit = StringBaseOpt.castObjectToString(filterMap.get("topUnit"), "");
            for (Object row : rows) {
                JSONObject jsonObject = (JSONObject) row;
                jsonObject.put("userName", CodeRepositoryUtil.getValue(topUnit, "userCode", jsonObject.getString("userCode"), "zh_CN"));
                jsonObject.put("unitName", CodeRepositoryUtil.getValue(topUnit, "unitCode", jsonObject.getString("unitCode"), "zh_CN"));
                result.add(jsonObject);
            }
            return result;
        } catch (ObjectException e) {
            throw e;
        } catch (Exception e) {
            logger.error("查询异常,异常信息：{}", e.getMessage());
            throw new ObjectException(ObjectException.UNKNOWN_EXCEPTION,
                I18nSupport.getMessage("error.500.query_log_failed", e.getMessage()), e);
        }
    }

    @Override
    public int deleteByTime(String topUnit, String beginDate) {
        if (StringUtils.isBlank(beginDate)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.specific_time_required"));
        }
        try {
            Date date = DatetimeOpt.smartPraseDate(beginDate);
            return operationLogDao.deleteLogsBefore(topUnit, date);
        } catch (ObjectException e) {
            throw e;
        } catch (Exception e) {
            logger.error("删除异常,异常信息：" + e.getMessage());
            return 0;
        }
    }

    /**
     * ESSearcher 分页参数为页码。校验完整窗口，与 ES 版一致拒绝深分页请求。
     */
    private void validatePagination(int pageNo, int pageSize) {
        if (pageSize <= 0) {
            return;
        }
        long resultWindow = (long) Math.max(pageNo - 1, 0) * pageSize + pageSize;
        if (resultWindow > maxResultWindow) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.es_result_window_exceeded", maxResultWindow));
        }
    }

    /**
     * ES 过滤语义到框架参数驱动 SQL 的翻译，规则见 document/operations/process/db-opt-log.md §3.4：
     * 白名单内字段原样透传（_gt/_ge/_lt/_le/_ne 等后缀框架原生翻译，无后缀标量 =、集合 IN；
     * _lk 对齐 ES wildcard 包含语义，值统一包裹 %）；
     * optTime 统一转 epoch 毫秒；文本三字段翻译为同组 OR LIKE；游标/分页键剔除。
     */
    private Map<String, Object> buildDbFilter(String topUnit, Map<String, Object> filterMap) {
        Map<String, Object> processed = new LinkedHashMap<>();
        String sortExpr = null;
        int textGroup = 0;
        if (StringUtils.isNotBlank(topUnit)) {
            processed.put("topUnit", topUnit);
        }
        if (filterMap != null) {
            for (Map.Entry<String, Object> entry : filterMap.entrySet()) {
                String key = entry.getKey();
                Object value = entry.getValue();
                if (StringUtils.isBlank(key) || value == null || CONTROL_KEYS.contains(key)) {
                    continue;
                }
                if (GeneralJsonObjectDao.SELF_ORDER_BY.equalsIgnoreCase(key)) {
                    sortExpr = StringBaseOpt.castObjectToString(value);
                    continue;
                }
                if (Strings.CI.equalsAny(key, "optContent", "newValue", "oldValue", "keyWord")) {
                    // ES multiMatch 三字段 OR → g{n}_ 同组 or LIKE
                    String like = "%" + escapeLike(String.valueOf(value)) + "%";
                    String group = "g" + textGroup++ + "_";
                    for (String field : TEXT_SEARCH_FIELDS) {
                        processed.put(group + field + "_lk", like);
                    }
                    continue;
                }
                String field = key.length() > 3 && key.charAt(key.length() - 3) == '_'
                    ? key.substring(0, key.length() - 3) : key;
                if (!FILTER_FIELDS.contains(field)) {
                    continue;
                }
                if ("optTime".equals(field)) {
                    Date optTime = DatetimeOpt.castObjectToDate(value);
                    if (optTime == null) {
                        continue;
                    }
                    value = optTime.getTime();
                }
                if (key.endsWith("_lk")) {
                    // ES 版 wildcard 是包含匹配，而框架 _lk 是裸 LIKE，值需自带 %
                    value = "%" + escapeLike(String.valueOf(value)) + "%";
                }
                processed.put(key, value);
            }
        }
        // 追加 logId 保底排序，与 ES 版 search_after 的稳定排序意图一致。
        processed.put(GeneralJsonObjectDao.SELF_ORDER_BY,
            (StringUtils.isBlank(sortExpr) ? "optTime desc" : sortExpr) + ", logId asc");
        return processed;
    }

    private static String escapeLike(String text) {
        return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
