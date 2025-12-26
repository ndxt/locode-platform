package net.locode.platform.pm.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.pm.service.DevelopTaskManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * @author codefan@sina.com
 */
@Tag(name = "项目文档", description = "项目帮助文档、操作手册 和 开发指南")
@Controller
@RequestMapping("/pm/task")
public class DevelopTaskController extends BaseController {

    @Autowired
    private DevelopTaskManager developTaskManager;

    // TODO: 待迁移, 接口包括以下功能
    // 1. 创建任务
    // 2. 修改任务
    // 3. 删除任务
    // 4. 获取任务
    // 5. 获取任务列表
    // 6. 更改任务状态
    // 7. 获取任务日志
    // 8. 添加任务日志
    // 9. 审核任务日志

}
