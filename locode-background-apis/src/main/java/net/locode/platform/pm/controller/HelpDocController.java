package net.locode.platform.pm.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.application.service.HistoryManager;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.pm.service.HelpDocManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "项目文档", description = "项目帮助文档、操作手册 和 开发指南")
@Controller
@RequestMapping("/pm/document")
public class HelpDocController extends BaseController {

    @Autowired
    private HelpDocManager helpDocManager;

    @Autowired
    private HistoryManager historyManager;

    // TODO: 待迁移, 接口包括以下功能
    // 1. 获取项目文档，树状结构目录
    // 2. 获取项目文档内容
    // 3. 创建项目文档
    // 4. 更新项目文档信息
    // 5. 更新项目文档内容
    // 6. 删除项目文档
    // 7. 移动项目文档
    // 8. 保存项目文档历史信息
    // 9. 获取文档历史信息列表
    // 10. 恢复历史版本

}
