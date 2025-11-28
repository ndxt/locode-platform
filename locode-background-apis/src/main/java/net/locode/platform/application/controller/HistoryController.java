package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "历史版本", description = "页面、接口、流程的历史版本，类似于git")
@Controller
@RequestMapping("/app/history")
public class HistoryController  extends BaseController {

    //TODO 待实现的接口
    // 1. 新建历史版本（包括：页面、接口、流程）
    // 2. 获取历史版本详情
    // 3. 修改版本的备注信息
    // 4. 删除历史版本
    // 5. 下载历史版本
    // 6. 导入一个版本
}
