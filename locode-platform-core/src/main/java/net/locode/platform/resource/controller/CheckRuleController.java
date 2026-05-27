package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.compiler.ObjectTranslate;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.DataCheckRule;
import net.locode.platform.resource.service.DataCheckRuleManager;
import net.locode.platform.resource.utils.DataCheckResult;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Tag(name = "校验规则接口", description = "数据校验规则维护接口")
@Controller
@RequestMapping("/res/check")
public class CheckRuleController extends BaseController {

    @Autowired
    private DataCheckRuleManager dataCheckRuleManager;

    @Operation(summary = "新增校验规则", description = "创建新的数据校验规则")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "checkRule.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    @RecordOperationLog(content = "创建校验规则：{checkRule.ruleName}", module = "checkRule", method = "create", topUnit = "checkRule.topUnit")
    public DataCheckRule createCheckRule(
            @Parameter(description = "校验规则", required = true) @RequestBody DataCheckRule checkRule,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkRule.setLastUpdator(currentUser.getUserCode());
        dataCheckRuleManager.saveNewObject(checkRule);
        return checkRule;
    }

    @Operation(summary = "修改校验规则", description = "更新已有的数据校验规则")
    @PutMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "checkRule.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    @RecordOperationLog(content = "修改校验规则：{checkRule.ruleName}", module = "checkRule", method = "update", topUnit = "checkRule.topUnit")
    public ResponseData updateCheckRule(
            @Parameter(description = "校验规则", required = true) @RequestBody DataCheckRule checkRule,
            HttpServletRequest request) {
        DataCheckRule dbRule = dataCheckRuleManager.getObjectById(checkRule.getRuleId());
        if (dbRule == null) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request, "DataCheckRule", checkRule.getRuleId()));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkRule.setLastUpdator(currentUser.getUserCode());
        dataCheckRuleManager.updateObject(checkRule);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除校验规则", description = "删除指定的校验规则")
    @DeleteMapping("/{ruleId}")
    @WrapUpResponseBody
    public ResponseData deleteCheckRule(
            @Parameter(description = "规则ID", required = true) @PathVariable String ruleId,
            HttpServletRequest request) {
        DataCheckRule dbRule = dataCheckRuleManager.getObjectById(ruleId);
        if (dbRule == null) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request, "DataCheckRule", ruleId));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertResourceAdmin(dbRule.getTopUnit(), currentUser.getUserCode());
        dataCheckRuleManager.deleteObjectById(ruleId);
        OperationLogCenter.log(OperationLog.create()
            .module("checkRule").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(dbRule.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除校验规则：" + dbRule.getRuleName() + "(" + ruleId + ")"));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "获取校验规则", description = "根据规则ID获取校验规则")
    @GetMapping("/{ruleId}")
    @WrapUpResponseBody
    public DataCheckRule getCheckRule(
            @Parameter(description = "规则ID", required = true) @PathVariable String ruleId,
            HttpServletRequest request) {
        DataCheckRule dbRule = dataCheckRuleManager.getObjectById(ruleId);
        if (dbRule == null) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(dbRule.getTopUnit())){
            return dbRule;
        }
        SecurityMetadata.assertAnyTeamMember(dbRule.getTopUnit(), currentUser.getUserCode());
        return dbRule;
    }

    @Operation(summary = "查询校验规则列表", description = "根据租户查询校验规则列表")
    @GetMapping("/list")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public PageQueryResult<DataCheckRule> listCheckRules(
            @Parameter(description = "租户ID", required = true) String topUnit,
            PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        List<DataCheckRule> rules = dataCheckRuleManager.listRulesByFilter(topUnit, filterMap, pageDesc);
        return PageQueryResult.createResult(rules, pageDesc);
    }

    @Operation(summary = "查询租户所有可以访问的校验规则列表")
    @GetMapping("/listAll")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public List<DataCheckRule> listCheckRules(
            @Parameter(description = "租户ID", required = true) String topUnit) {
        return dataCheckRuleManager.listRulesByTopUnitWithSystem(topUnit);
    }

    @PostMapping(value = "/testFormula")
    @Operation(summary = "测试表达式")
    @WrapUpResponseBody
    public Object testFormula(@RequestBody JSONObject jsonObject) {
        VariableFormula variableFormula = new VariableFormula();
        variableFormula.setExtendFuncMap(DataCheckResult.extraFunc);
        variableFormula.setTrans( new ObjectTranslate(jsonObject.get("params")));
        variableFormula.setFormula(jsonObject.containsKey("formula")?jsonObject.getString("formula"):"");
        return variableFormula.calcFormula();
    }

}
