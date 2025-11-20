package net.locode.platform.application.service;

import net.locode.platform.application.po.ApplicationInfo;

/**
 * 应用管理服务接口
 * 定义应用相关的业务操作接口
 */
public interface ApplicationManager {
    //创建应用，返回应用ID
    /**
     * 创建应用，同时要创建 用户组、文件库、文件库的根目录、静态资源目录、开发文件目录、应用附件目录
     */
    ApplicationInfo getApplicationInfoById(String applicationId);
}
