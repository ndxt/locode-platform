package net.locode.platform.resource.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "数据字典管理接口", description = "数据字典维护接口，包括数据字典类别和明细的维护")
@Controller
@RequestMapping("/dict")
public class DictionaryController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;
}
