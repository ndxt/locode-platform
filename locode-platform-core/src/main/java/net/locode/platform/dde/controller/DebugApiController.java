package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.compiler.ObjectTranslate;
import com.centit.support.compiler.VariableFormula;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;

/**
 * 调试时接口，调试DDE数据处理引擎
 * @author codefan@sina.com
 */
@Tag(name = "调试时接口", description = "调试DDE数据处理引擎")
@Controller
@RequestMapping("/dde/debug")
public class DebugApiController extends DoApiController {
    /**
     * 草稿-----------请求方法
     */
    @GetMapping(value = "/{optApiId}")
    @Operation(summary = "草稿：立即执行任务GET")
    public void runGetDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_GET,
                null, request, response);
    }

    @PostMapping(value = "/{optApiId}")
    @Operation(summary = "草稿：立即执行任务POST")
    public void runPostDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                         HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_POST,
                null, request, response);
    }

    @PutMapping(value = "/{optApiId}")
    @Operation(summary = "草稿：立即执行任务PUT")
    public void runPutDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_PUT,
                null, request, response);
    }

    @DeleteMapping(value = "/{optApiId}")
    @Operation(summary = "草稿：立即执行任务DELETE")
    public void runDelDraftTaskExchange(@PathVariable String optApiId, HttpServletRequest request,
                                        HttpServletResponse response) throws IOException {
        returnObject(optApiId, ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_DELETE,
                null, request, response);
    }

    @PostMapping(value = "/testFormula")
    @Operation(summary = "测试表达式")
    @WrapUpResponseBody
    @CertificateFilter
    public Object testFormula(@RequestBody JSONObject jsonObject) {
        VariableFormula variableFormula = new VariableFormula();
        variableFormula.setExtendFuncMap(DataSetOptUtil.extendFuncs);
        variableFormula.setTrans( new ObjectTranslate(jsonObject.get("params")));
        variableFormula.setFormula(jsonObject.containsKey("formula")?jsonObject.getString("formula"):"");
        return variableFormula.calcFormula();
    }

}
