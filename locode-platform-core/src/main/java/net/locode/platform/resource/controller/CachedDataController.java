package net.locode.platform.resource.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 缓存数据接口, 对应老版本的CP
 * @author codefan@sina.com
 */
@Tag(name = "缓存数据接口", description = "获取缓存的数据字、组织用户信息接口")
@Controller
@RequestMapping("/res/cached")
public class CachedDataController extends BaseController {

}
