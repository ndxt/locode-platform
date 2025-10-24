package net.locode.platform.application.service.impl;

import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.config.ApplicationProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service("applicationManager")
@Transactional
public class ApplicationManagerImpl implements ApplicationManager {

    @Autowired
    private ApplicationProperties applicationProperties;

    /**
     * 创建应用，同时要创建 用户组、文件库、文件库的根目录、静态资源目录、开发文件目录、应用附件目录
     */
    public void createApplicationInfo(String appId, String appName, String appDesc) {

    }
}
