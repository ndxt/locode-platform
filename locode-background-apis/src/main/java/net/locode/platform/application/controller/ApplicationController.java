package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 应用信息控制器
 * 用于处理应用信息和资源维护相关的HTTP请求
 */
@Tag(name = "应用信息、资源维护", description = "应用信息、资源分配")
@Controller
@RequestMapping("/app/info")
public class ApplicationController  extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    //TODO: 相关接口
    // 1. 新增应用（项目）：创建项目、项目组成员、内置模块（应用入口和通用模块）
    // 2. 修改应用基本信息
    // 3. 删除应用
    // 4. 获取应用列表
    // 5. 获取应用详情
    // 6. 修改应用前端相关配置信息
    // 7. 更换应用负责人（项目经理）
    // 8. 配置项目资源（不包括国际化资源）
    // 9. 获取应用资源列表

}
