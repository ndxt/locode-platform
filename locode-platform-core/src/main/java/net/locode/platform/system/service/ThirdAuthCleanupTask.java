package net.locode.platform.system.service;

/**
 * 第三方认证过期状态清理任务。
 */
public interface ThirdAuthCleanupTask {

    /**
     * 清理过期的第三方认证状态。
     *
     * @return 清理的记录数
     */
    int cleanExpiredStates();
}
