package net.locode.platform.resource.transaction;

import jakarta.annotation.PreDestroy;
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

    @PreDestroy
    public void closeAll() {
        AbstractDBConnectPools.closeAllDataSources();
        AbstractRedisConnectPools.closeAllRedisClients();
    }
}
