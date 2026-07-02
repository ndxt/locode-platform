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
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;

import java.util.List;

/**
 * 一次性页面（生成式页面）接口——供 IM 智能助手使用
 *
 * relEntityId = 发起人 userCode；isAccept = 提交人是否已确认。
 * 提交数据由前端调用 PageSchema 内绑定的业务接口处理。
 */
@Tag(name = "即时通讯消息管理", description = "IM 智能助手一次性页面接口")
@Controller
@RequestMapping("/im/onetime")
public class OneTimePageController extends BaseController {

    @Autowired
    private OneTimePageManager oneTimePageManager;

    @Operation(summary = "获取一次性页面内容")
    @GetMapping("/{pageId}")
    @WrapUpResponseBody
    @CertificateFilter
    public OneTimePage getOneTimePage(@PathVariable String pageId) {
        return oneTimePageManager.getOneTimePage(pageId);
    }

    @Operation(summary = "确认/提交一次性页面（标记 isAccept）")
    @PostMapping("/{pageId}/accept")
    @WrapUpResponseBody
    @CertificateFilter
    public OneTimePage acceptOneTimePage(@PathVariable String pageId) {
        return oneTimePageManager.acceptOneTimePage(pageId);
    }

    @Operation(summary = "当前用户发起的一次性页面列表")
    @GetMapping("/list")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<OneTimePage> listMyOneTimePages(PageDesc pageDesc, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        List<OneTimePage> list = oneTimePageManager.listByRelEntityId(currentUser);
        return PageQueryResult.createResult(list, pageDesc);
    }
}
