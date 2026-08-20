package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.workflow.dao.FlowEventDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;

/**
 * 流程运行数据清理服务（可靠性 R-D1）。
 *
 * <p>事件表终态行（S/F/E）无任何读方，按保留期物理删除；分批提交防长事务。
 * 实例归档（R-D2）与物理清理（R-D3，默认关闭）另行扩展本类。</p>
 */
@Service
public class FlowDataCleanupServiceImpl {

    private static final Logger logger = LoggerFactory.getLogger(FlowDataCleanupServiceImpl.class);

    /** 事件终态行保留期（天）——决策点 3：常量定义，暂不做配置化 */
    public static final int EVENT_TTL_DAYS = 90;

    /** 终态实例归档保留期（天）——决策点 3：常量定义，暂不做配置化 */
    public static final int ARCHIVE_RETENTION_DAYS = 180;

    /** 归档单批实例数上限 */
    private static final int ARCHIVE_BATCH = 500;

    /** 单批删除上限（分批提交） */
    private static final int EVENT_DELETE_BATCH = 5000;

    /** 单轮最多批次数（防单次调度占用过长） */
    private static final int MAX_BATCHES_PER_ROUND = 20;

    @Autowired
    private FlowEventDao flowEventDao;

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    /**
     * 清理保留期外的终态流程事件。
     *
     * @return 本轮累计删除行数
     */
    @Transactional
    public int cleanupExpiredEvents() {
        Date before = DatetimeOpt.addDays(DatetimeOpt.currentUtilDate(), -EVENT_TTL_DAYS);
        int total = 0;
        for (int batch = 0; batch < MAX_BATCHES_PER_ROUND; batch++) {
            int deleted = flowEventDao.deleteTerminalEventsBefore(before, EVENT_DELETE_BATCH);
            total += deleted;
            if (deleted < EVENT_DELETE_BATCH) {
                break;
            }
        }
        if (total > 0) {
            logger.info("流程事件 TTL 清理完成：删除 {} 行终态事件（保留期 {} 天）", total, EVENT_TTL_DAYS);
        }
        return total;
    }

    /**
     * 归档保留期外的终态实例（R-D2，标记式归档：ARCHIVED='1'，数据留原表、常规查询排除）。
     * 选批守卫（终态+期满+在档+无未终态子流程）由 DAO 的 listArchivableInstanceIds 保证；
     * 物理清理（R-D3）按决策点 6 首期默认关闭，不提供执行入口。
     *
     * @return 本轮实际归档实例数
     */
    @Transactional
    public int archiveExpiredInstances() {
        Date before = DatetimeOpt.addDays(DatetimeOpt.currentUtilDate(), -ARCHIVE_RETENTION_DAYS);
        List<String> ids = flowInstanceDao.listArchivableInstanceIds(before, ARCHIVE_BATCH);
        if (ids.isEmpty()) {
            return 0;
        }
        int marked = flowInstanceDao.markArchived(ids);
        if (marked > 0) {
            logger.info("流程实例归档完成：本批标记 {} 个终态实例（保留期 {} 天，选批 {}）",
                marked, ARCHIVE_RETENTION_DAYS, ids.size());
        }
        return marked;
    }
}
