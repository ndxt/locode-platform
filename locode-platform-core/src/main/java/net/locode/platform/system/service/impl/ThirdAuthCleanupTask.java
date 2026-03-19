package net.locode.platform.system.service.impl;

import net.locode.platform.system.dao.ThirdAuthStateDao;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 第三方认证状态清理定时任务
 * 用于清理过期的认证状态记录
 *
 * 使用方式：
 * 1. 在定时任务调度器中配置调用 cleanExpiredStates() 方法
 * 2. 建议每小时执行一次
 */
@Component("thirdAuthCleanupTask")
@Transactional
public class ThirdAuthCleanupTask {

    private static final Logger logger = LoggerFactory.getLogger(ThirdAuthCleanupTask.class);

    @Autowired
    private ThirdAuthStateDao thirdAuthStateDao;

    /**
     * 清理过期的认证状态记录
     * 建议每小时执行一次
     *
     * @return 清理的记录数
     */
    public int cleanExpiredStates() {
        try {
            int count = thirdAuthStateDao.cleanExpiredStates();
            if (count > 0) {
                logger.info("清理过期的第三方认证状态记录: {} 条", count);
            }
            return count;
        } catch (Exception e) {
            logger.error("清理过期认证状态失败", e);
            return 0;
        }
    }
}
