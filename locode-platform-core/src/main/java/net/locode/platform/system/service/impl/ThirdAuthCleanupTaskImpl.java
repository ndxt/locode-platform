package net.locode.platform.system.service.impl;

import net.locode.platform.system.dao.ThirdAuthStateDao;
import net.locode.platform.system.service.ThirdAuthCleanupTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 第三方认证过期状态清理任务实现。
 */
@Component("thirdAuthCleanupTask")
@Transactional
public class ThirdAuthCleanupTaskImpl implements ThirdAuthCleanupTask {

    private static final Logger logger = LoggerFactory.getLogger(ThirdAuthCleanupTaskImpl.class);

    @Autowired
    private ThirdAuthStateDao thirdAuthStateDao;

    @Override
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
