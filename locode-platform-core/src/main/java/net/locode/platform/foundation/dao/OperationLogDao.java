package net.locode.platform.foundation.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import net.locode.platform.framework.logbook.OperationLog;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.util.Date;

/**
 * 操作日志的本库 DAO（framework.elastic-search.enabled=false 时装配）。
 * ES 场景操作日志只写索引、无数据库表；本 DAO 按 OperationLog 上的
 * @Table 注解映射 f_operation_log 表（OPT_TIME 为 epoch 毫秒）。
 *
 * @author codefan@sina.com
 */
@Repository("operationLogDao")
@ConditionalOnProperty(prefix = "framework.elastic-search", name = "enabled", havingValue = "false")
public class OperationLogDao extends BaseDaoImpl<OperationLog, String> {

    /**
     * 清理指定租户在某时间点（含）之前的日志
     * @param topUnit 租户
     * @param endTime 截止时间（含）
     * @return 删除的记录数
     */
    public int deleteLogsBefore(String topUnit, Date endTime) {
        return DatabaseOptUtils.doExecuteSql(this,
            "delete from f_operation_log where TOP_UNIT = ? and OPT_TIME <= ?",
            new Object[]{topUnit, endTime.getTime()});
    }
}
