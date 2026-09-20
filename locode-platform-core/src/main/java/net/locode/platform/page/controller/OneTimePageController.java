package net.locode.platform.page.controller;

import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.po.OneTimePage;
import net.locode.platform.page.service.OneTimePageManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 一次性页面（生成式页面）接口——供 IM 智能助手使用
 * 页面由前端 agent 生成后通过保存接口落库；creator = 当前登录用户（生成者）。
 * 所有操作均校验 creator == 当前用户（仅生成者可查询/接受/删除自己的页面）。
 * 提交数据由前端调用 PageSchema 内绑定的业务接口处理。
 */
@Tag(name = "一次性页面（生成式页面）接口", description = "IM 智能助手一次性页面接口")
@Controller
@RequestMapping("/page/onetime")
public class OneTimePageController extends BaseController {

    @Autowired
    private OneTimePageManager oneTimePageManager;

    @Operation(summary = "保存一次性页面（前端 agent 生成后落库）")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter
    public OneTimePage createOneTimePage(@RequestBody OneTimePage page, HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        return oneTimePageManager.createOneTimePage(page, currentUser);
    }

    @Operation(summary = "获取一次性页面内容（仅生成者）")
    @GetMapping("/{pageId}")
    @WrapUpResponseBody
    @CertificateFilter
    public OneTimePage getOneTimePage(@PathVariable String pageId, HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        return oneTimePageManager.getOneTimePage(pageId, currentUser);
    }

    @Operation(summary = "确认/提交一次性页面（标记 isAccept，仅生成者）")
    @PostMapping("/{pageId}/accept")
    @WrapUpResponseBody
    @CertificateFilter
    public OneTimePage acceptOneTimePage(@PathVariable String pageId, HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        return oneTimePageManager.acceptOneTimePage(pageId, currentUser);
    }

    @Operation(summary = "删除一次性页面（仅生成者）", description = "仅删除页面，不删除关联会话或撤销已提交业务")
    @DeleteMapping("/{pageId}")
    @WrapUpResponseBody
    @CertificateFilter
    public void deleteOneTimePage(@PathVariable String pageId, HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        oneTimePageManager.deleteOneTimePage(pageId, currentUser);
    }

    @Operation(summary = "当前用户生成的一次性页面列表")
    @GetMapping("/list")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<OneTimePage> listMyOneTimePages(PageDesc pageDesc, HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        Map<String, Object> params = BaseController.collectRequestParameters(request);
        params.put("creator", currentUser);
        List<OneTimePage> list = oneTimePageManager.listMyOneTimePages(params, pageDesc);
        return PageQueryResult.createResult(list, pageDesc);
    }
}
