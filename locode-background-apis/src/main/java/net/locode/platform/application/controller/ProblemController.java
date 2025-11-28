package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * @author codefan@sina.com
 * 编译问题管理，对应老版本的 Questions
 */
@Tag(name = "应用编译问题", description = "记录应用的编译问题，包括：页面、接口、流程的配置问题")
@Controller
@RequestMapping("/app/problem")
public class ProblemController  extends BaseController {

    //TODO 待实现的接口
    // 1. 新建一个问题
    // 2. 查询问题列表
    // 3. 查询问题详情
    // 4. 删除和某一个对象相关的所有问题
}
