package net.locode.platform.resource.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.resource.service.MetaDataManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "数据可元数据管理")
@Controller
@RequestMapping("/res/meta")
public class MetaDataController extends BaseController {

    @Autowired
    private MetaDataManager metaDataManager;




}
