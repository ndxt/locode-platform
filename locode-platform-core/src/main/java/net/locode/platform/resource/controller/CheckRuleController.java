package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.compiler.ObjectTranslate;
import com.centit.support.compiler.VariableFormula;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.resource.utils.DataCheckResult;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "校验规则接口", description = "数据校验规则维护接口")
@Controller
@RequestMapping("/res/check")
public class CheckRuleController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    // TODO: 添加校验规则 正删改查接口，和测试接口，


    @PostMapping(value = "/testFormula")
    @Operation(summary = "测试表达式")
    @WrapUpResponseBody
    public Object testFormula(@RequestBody JSONObject jsonObject) {
        VariableFormula variableFormula = new VariableFormula();
        variableFormula.setExtendFuncMap(DataCheckResult.extraFunc);
        variableFormula.setTrans(new ObjectTranslate(jsonObject.containsKey("jsonString")?jsonObject.get("jsonString"):""));
        variableFormula.setFormula(jsonObject.containsKey("formula")?jsonObject.getString("formula"):"");
        return variableFormula.calcFormula();
    }

}
