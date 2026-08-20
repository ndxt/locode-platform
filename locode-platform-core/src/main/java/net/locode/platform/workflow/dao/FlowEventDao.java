package net.locode.platform.workflow.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.workflow.po.FlowEventInfo;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Repository
public class FlowEventDao extends BaseDaoImpl<FlowEventInfo, String> {
    //public static final Logger logger = LoggerFactory.getLogger(FlowEventDao.class);

    /**
     * 获取所有的未处理事件，用于定时任务
     * @param maxRows 最大行数
     * @return 待处理的任务
     */
    public List<FlowEventInfo> listEventForOpt(int maxRows) {
        return this.listObjectsByProperties(
            CollectionsOpt.createHashMap("optState",
                "N"), 0, maxRows);
    }

    /**
     * 乐观认领待处理事件：仅当事件仍处于 N 状态时置为 P（处理中）并刷新认领时间。
     * 集群多实例并发调度同一事件时，只有一个实例的 UPDATE 命中（其余返回 0），
     * 以此实现定时任务的事件抢占，替代"配置单实例启用"的运维约定。
     *
     * @param event 待认领的事件
     * @return 实际认领行数（0 表示已被其他实例抢先认领）
     */
    @Transactional
    public int claimEvent(FlowEventInfo event) {
        return DatabaseOptUtils.doExecuteSql(this,
            "update f_flow_event_info set OPT_STATE='" + FlowEventInfo.OPT_STATE_PROCESSING + "', OPT_TIME=? " +
                "where FLOW_EVENT_ID=? and OPT_STATE='" + FlowEventInfo.OPT_STATE_NORMAL + "'",
            new Object[]{new java.util.Date(), event.getFlowEventId()});
    }

    /**
     * 物理删除保留期外的终态事件（R-D1 事件 TTL 清理）。
     * 终态行（S 成功/F 失败/E 失效）无任何读方；P（处理中）行须避开认领窗口——
     * 本方法条件含 OPT_TIME &lt; before，调用方传 now-保留期，天然远超 10 分钟认领窗。
     *
     * @param before 删除该时间之前到达终态的事件（OPT_TIME &lt; before）
     * @param maxRows 单批上限（分批提交，防长事务）
     * @return 本批实际删除行数
     */
    @Transactional
    public int deleteTerminalEventsBefore(java.util.Date before, int maxRows) {
        return DatabaseOptUtils.doExecuteSql(this,
                "delete from f_flow_event_info where OPT_TIME < ? and OPT_STATE in ('" +
                        FlowEventInfo.OPT_STATE_SUCCESS + "','" + FlowEventInfo.OPT_STATE_FAILED +
                        "','" + FlowEventInfo.OPT_STATE_EXPIRED + "') limit " + Math.max(1, maxRows),
                new Object[]{before});
    }

    /**
     * 恢复超时认领：认领后长时间停留在 P 状态（处理实例崩溃）的事件重新置回 N 入队。
     *
     * @param staleBefore 认领时间早于该时刻的 P 状态事件将被复位
     * @return 实际复位行数
     */
    @Transactional
    public int recoverStaleClaims(java.util.Date staleBefore) {
        return DatabaseOptUtils.doExecuteSql(this,
            "update f_flow_event_info set OPT_STATE='" + FlowEventInfo.OPT_STATE_NORMAL + "' " +
                "where OPT_STATE='" + FlowEventInfo.OPT_STATE_PROCESSING + "' and OPT_TIME<?",
            new Object[]{staleBefore});
    }
}
