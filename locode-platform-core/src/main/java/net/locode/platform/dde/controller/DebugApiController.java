package net.locode.platform.dde.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.dde.utils.ConstantValue;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;

/**
 * DDE 草稿执行接口，执行草稿中的数据处理流程
 * @author codefan@sina.com
 */
@Tag(name = "DDE草稿执行接口", description = "执行DDE草稿数据处理流程")
@Controller
@RequestMapping("/dde/runDraft")
public class DebugApiController extends DoApiController {

    @GetMapping(value = "/{optApiId}")
    @Operation(summary = "草稿(draft)：执行GET方法")
    public void runGetDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_GET,
                null, request, response);
    }

    @PostMapping(value = "/{optApiId}")
    @Operation(summary = "草稿(draft)：执行POST方法")
    public void runPostDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                         HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_POST,
                null, request, response);
    }

    @PutMapping(value = "/{optApiId}")
    @Operation(summary = "草稿(draft)：执行PUT方法")
    public void runPutDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_PUT,
                null, request, response);
    }

    @DeleteMapping(value = "/{optApiId}")
    @Operation(summary = "草稿(draft)：执行DELETE方法")
    public void runDelDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_DELETE,
                null, request, response);
    }

}
