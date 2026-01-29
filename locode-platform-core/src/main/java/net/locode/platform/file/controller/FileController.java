package net.locode.platform.file.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.controller.BaseController;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 维护 文件库 和 文件目录
 * @author codefan@sina.com
 */
@Controller
@RequestMapping("/file/info")
@Tag(name = "文件库、文件目录维护", description = "文件库、文件目录维护")
public class FileController extends BaseController {
    private static final Logger logger = LoggerFactory.getLogger(FileController.class);

    @Autowired
    private FileManager fileManager;

    //创建库接口

    //修改库接口

    //删除库接口

    //查询库列表接口

    //查询单个库接口

    //增加目录接口

    //修改目录接口

    //删除目录接口

    //查询目录类别接口

    //查询目录中文件接口

    //查询文件信息接口

    //修改文件信息接口

    //删除文件接口
}
