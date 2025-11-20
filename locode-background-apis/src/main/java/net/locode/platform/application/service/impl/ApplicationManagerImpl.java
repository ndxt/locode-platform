package net.locode.platform.application.service.impl;

import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.config.ApplicationProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 应用管理服务实现类
 * 实现应用相关的业务操作
 */
@Service("applicationManager")
@Transactional
public class ApplicationManagerImpl implements ApplicationManager {

    @Autowired
    private ApplicationProperties applicationProperties;

    /**
     * 创建应用信息
     * @param applicationId 应用ID
     * @param appName 应用名称
     * @param appDesc 应用描述
     * 同时要创建 用户组、文件库、文件库的根目录、静态资源目录、开发文件目录、应用附件目录
     */
    public void createApplicationInfo(String applicationId, String appName, String appDesc) {

    }
}
