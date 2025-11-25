package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "应用版本管理", description = "维护应用的版本，和git关联")
@Controller
@RequestMapping("/app/version")
public class ApplicationVersionController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    //TODO: 相关接口
    // 1. 版本管理
    // 2. 新建版本
    // 3. 版本列表
    // 4. 版本删除
    // 5. 恢复版本
    // 6. 版本对比
    // 7. git同步
    // 8. 导出版本 ： 导出向导
    // 9. 导入版本 ： 导入向导

}
