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

    /* TODO 创建下列接口
     * 新建应用
     *
     * 修改应用基本信息
     *
     * 查询某个租户下的应用，参数为当前用户是否可以编辑
     *
     * 删除应用
     *
     * 更改应用的负责人
     *
     * 更改应用的服务资源授权信息
     *
     * 更改应用的前端配置信息
     *
     * 获取应用配总体需求文档 ：这个放在入口模块中
     */
}
