package net.locode.platform.resource.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.resource.service.MetaObjectService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "表中的数据管理", description = "数据库表表中的数据管理")
@Controller
@RequestMapping("/res/data")
public class MetaObjectController extends BaseController {

    @Autowired
    private MetaObjectService metaObjectService;




}
