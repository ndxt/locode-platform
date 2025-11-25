package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * @author codefan@sina.com
 * 移动端APP维护接口，对应来版本的AppInfoController
 */
@Tag(name = "移动端APP安装包维护", description = "移动端APP安装包维护")
@Controller
@RequestMapping("/app/pkg")
public class MobileAppController  extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    //TODO 待实现的接口
    // 1. 获取移动端APP安装包列表
    // 2. 新建一个版本
    // 3. 删除一个版本
}
