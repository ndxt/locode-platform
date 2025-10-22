package net.locode.platform.file.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 维护 文件库 和 文件目录
 * @author codefan@sina.com
 */
@Controller
@RequestMapping("/file")
@Tag(name = "文件库、文件目录维护", description = "文件库、文件目录维护")
public class FileController extends BaseController {
    private static final Logger logger = LoggerFactory.getLogger(FileController.class);
}
