package net.locode.platform.dde.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.cache.VersionedCache;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Date;

/**
 * 已发布 API 元信息缓存（模式 C：版本号校验）。
 *
 * <p>每次读取都校验 DB 的 {@code publish_time} 版本号，与缓存一致则返回缓存（省去对象组装），
 * 不一致才重载（{@code compute} single-flight）。这是项目中<b>唯一要求与 DB 强一致</b>的缓存：
 * <ul>
 *   <li>API 发布/删除/回收（更新 publish_time）→ 自动检测版本变化并刷新；</li>
 *   <li>改 fakeData/EXT_PROPS（不更新 publish_time）的写操作需主动调 {@link #evict}。</li>
 * </ul>
 *
 * <p>替代原 {@code DoApiController.optApiCachedMap}（每 Controller 一份实例、无上限、
 * get/check/put 非原子无 single-flight）。
 */
@Service
public class OptApiInfoCache {

    private final VersionedCache<String, OptApiInfo> cache;

    @Autowired
    public OptApiInfoCache(OptApiInfoDao optApiInfoDao) {
        this.cache = new VersionedCache<>(
            optApiInfoDao::getApiPublishTime,        // 版本号来源：查 DB publish_time
            optApiInfoDao::getObjectById,            // 重载：全量加载 OptApiInfo
            (cached, dbTime) -> dbTime != null
                && DatetimeOpt.compareTwoDate((Date) dbTime, cached.getPublishTime()) == 0);
    }

    public OptApiInfo get(String optApiId) {
        return cache.get(optApiId);
    }

    /** 主动失效（用于不更新 publish_time 的写操作，如改 fakeData） */
    public void evict(String optApiId) {
        cache.evict(optApiId);
    }
}
