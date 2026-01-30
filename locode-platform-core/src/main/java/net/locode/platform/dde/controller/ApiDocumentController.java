package net.locode.platform.dde.controller;


import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.dde.service.ApiDocumentManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "api接口规格文档")
@RestController
@RequestMapping(value = "/dde/doc")
public class ApiDocumentController extends DoApiController {

    @Autowired
    private ApiDocumentManager apiDocumentManager;
    // 根据接口ID获取接口信息
    // 前端页面 按照项目 来展示，

}
