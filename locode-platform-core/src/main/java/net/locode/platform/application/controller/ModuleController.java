package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * @author codefan@sina.com
 * 模块定义接口。
 */
@Tag(name = "应用模块管理", description = "应用模块信息维护、设计文档、表结构设计")
@Controller
@RequestMapping("/app/module")
public class ModuleController extends BaseController {

    //TODO 待实现的接口
    // 1. 新建一个模块
    // 2. 删除一个模块
    // 3. 获取一个模块
    // 4. 修改模块基本信息
    // 5. 修改模块需求文档信息
    // 6. 获取模块数据关系图
    // 7. 修改模块数据关系图
    // 8. 按应用获取模块列表（树状结构）
}
