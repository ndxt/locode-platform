package net.locode.platform.dde.controller;


import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "api接口规格文档")
@RestController
@RequestMapping(value = "/dde/doc")
public class ApiDocumentController extends DoApiController {
    // 根据接口ID获取接口信息
    // 前端页面 按照项目 来展示，

}
