package net.locode.platform.resource.transaction;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * 统一管理静态资源池的应用生命周期。
 *
 * <p>连接池不是 Spring Bean，Context 关闭时不会自动调用其 close 方法；如果没有
 * 这个桥接组件，热重载和测试上下文重建会留下 Hikari housekeeper、Redis 客户端
 * 及底层连接。</p>
 */
@Component
public class ResourcePoolLifecycle {
    private static final Logger logger = LoggerFactory.getLogger(ResourcePoolLifecycle.class);

    @PreDestroy
    public void closeAll() {
        TransactionScopeMetrics.Snapshot snapshot = TransactionScopeMetrics.snapshot();
        if (snapshot.active() > 0) {
            logger.warn("应用关闭时仍有 {} 个 DDE 事务 scope 活跃，已关闭全局池；请检查线程泄露。",
                snapshot.active());
        }
        AbstractDBConnectPools.closeAllDataSources();
        AbstractRedisConnectPools.closeAllRedisClients();
    }
}
