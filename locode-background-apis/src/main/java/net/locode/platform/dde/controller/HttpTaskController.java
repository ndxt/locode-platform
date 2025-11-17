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
 */
@Tag(name ="Http触发任务响应",  description = "Http触发任务响应")
@RestController
@RequestMapping(value = "run")
public class HttpTaskController extends DoApiController {

    /**
     * 草稿-----------请求方法
     */
    @GetMapping(value = "/draft/{optApiId}")
    @Operation(summary = "草稿：立即执行任务GET")
    public void runGetDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_GET,
            null, request, response);
    }

    @PostMapping(value = "/draft/{optApiId}")
    @Operation(summary = "草稿：立即执行任务POST")
    public void runPostDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                         HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_POST,
            null, request, response);
    }

    @PutMapping(value = "/draft/{optApiId}")
    @Operation(summary = "草稿：立即执行任务PUT")
    public void runPutDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_PUT,
            null, request, response);
    }

    @DeleteMapping(value = "/draft/{optApiId}")
    @Operation(summary = "草稿：立即执行任务DELETE")
    public void runDelDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_DELETE,
            null, request, response);
    }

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
