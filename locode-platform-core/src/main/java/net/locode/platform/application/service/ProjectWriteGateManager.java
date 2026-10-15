package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserInfo;

import java.util.function.Supplier;
import java.util.Map;

/** 项目内容写入共用的同事务行锁和客户端代数门禁。 */
public interface ProjectWriteGateManager {
    enum WriteMode { CONTENT, VERSION }

    /** 必须由真实平台数据库事务调用；嵌套同项目写入加入原 scope。 */
    <T> T execute(String applicationId, String expectedGeneration, UserInfo user,
                  WriteMode mode, Supplier<T> mutation);

    /** 保留已有资源配置管理员权限，仅允许 CONTENT 与实际应用租户的资源配置。 */
    <T> T executeResourceConfiguration(String applicationId, String expectedGeneration, UserInfo user, Supplier<T> mutation);

    /** 共享对象按真实影响项目排序锁定；每个实际变化项目一次 CONTENT 计数。 */
    <T> T executeShared(Map<String, String> expectedGenerations, UserInfo user, Supplier<T> mutation);

    /** 共享资源配置保持每个实际项目租户的 ResourceAdmin 权限。 */
    <T> T executeSharedResourceConfiguration(Map<String, String> expectedGenerations, UserInfo user, Supplier<T> mutation);

    /** 在实际领域变更后调用；纯读取、幂等回执重读不调用。 */
    void markChanged(String applicationId);

    /** scope 内返回此次事务成功时的计数；scope 外返回真实已存计数。 */
    JSONObject projectState(String applicationId);

    /** 内部批量写入必须加入已有同项目 scope，不从服务器当前代数造请求证据。 */
    void requireScope(String applicationId, WriteMode minimumMode);

    /** 仅从同事务已验证的 scope 继承原代数；无 scope 时拒绝，不读取当前数据库代数。 */
    String scopeGeneration(String applicationId);
}
