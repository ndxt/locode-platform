package net.locode.platform.dde.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.dde.utils.ConstantValue;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;

/**
 * @author zhf
 * @author codefan@sina.com
 */
@Tag(name ="Http触发任务响应",  description = "Http触发任务响应")
@RestController
@RequestMapping(value = "/dde/run")
public class RunApiController extends DoApiController {

    /**
     * 发布-------请求方法
     */
    @GetMapping(value = "/{optApiId}")
    @Operation(summary = "发布：立即执行任务GET")
    public void runGetTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                   HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_GET,
            null, request, response);
    }

    @PostMapping(value = "/{optApiId}")
    @Operation(summary = "发布：立即执行任务POST")
    public void runPostTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                    HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_POST,
            null, request, response);
    }

    @PutMapping(value = "/{optApiId}")
    @Operation(summary = "发布：立即执行任务PUT")
    public void runPutTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                   HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_PUT,
            null, request, response);
    }

    @DeleteMapping(value = "/{optApiId}")
    @Operation(summary = "发布：立即执行任务DELETE")
    public void runDelTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                   HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_DELETE,
            null, request, response);
    }

}
