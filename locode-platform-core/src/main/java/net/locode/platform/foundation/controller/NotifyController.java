package net.locode.platform.foundation.controller;

import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.foundation.po.SystemNotice;
import net.locode.platform.foundation.service.SystemNoticeManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "系统通知", description = "系统通知维护接口")
@Controller
@RequestMapping("/sys/notice")
public class NotifyController extends BaseController {

    @Autowired
    private SystemNoticeManager systemNoticeManager;

    @Operation(summary = "获取用户未读通知数量", description = "用于显示角标")
    @GetMapping("/unread/count")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public int countUserUnreadNotice(@RequestParam String topUnit,
                                      @RequestParam(required = false) String application,
                                      HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        return systemNoticeManager.countUserUnreadNotice(topUnit, application, currentUser.getUserCode());
    }

    @Operation(summary = "获取用户通知列表", description = "分页查询用户通知")
    @GetMapping("/list")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public PageQueryResult<SystemNotice> listUserNotice(@RequestParam String topUnit,
                                                         @RequestParam(required = false) String application,
                                                         @RequestParam(defaultValue = "U") String noticeStatus,
                                                         PageDesc pageDesc,
                                                         HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        List<SystemNotice> notices = systemNoticeManager.listUserNotice(
            topUnit, application, currentUser.getUserCode(), noticeStatus, pageDesc);
        return PageQueryResult.createResult(notices, pageDesc);
    }

    @Operation(summary = "获取用户通知详情")
    @GetMapping("/detail/{noticeId}")
    @WrapUpResponseBody
    @CertificateFilter
    public SystemNotice getNoticeDetail(@PathVariable String noticeId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        return systemNoticeManager.getSystemNoticeById(noticeId, currentUser.getUserCode());
    }

    @Operation(summary = "删除用户通知")
    @DeleteMapping("/delete/{noticeId}")
    @WrapUpResponseBody
    @CertificateFilter
    public void deleteUserNotice(@PathVariable String noticeId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        systemNoticeManager.deleteSystemNotice(noticeId, currentUser.getUserCode());
    }

    @Operation(summary = "更新用户通知状态", description = "标记为已读或未读")
    @PutMapping("/status/{noticeId}")
    @WrapUpResponseBody
    public void updateNoticeStatus(@PathVariable String noticeId,
                                    @RequestParam String noticeStatus,
                                    HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        systemNoticeManager.updateNoticeStatus(noticeId, currentUser.getUserCode(), noticeStatus);
    }

    @Operation(summary = "管理员查询通知", description = "查询应用下发送失败和未发送的通知")
    @GetMapping("/admin/list")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", projectId = "applicationId",
            groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public PageQueryResult<SystemNotice> listApplicationNotice(@RequestParam String topUnit,
                                                                @RequestParam String applicationId,
                                                                @RequestParam(required = false) String sendType,
                                                                @RequestParam(defaultValue = "F") String noticeStatus,
                                                                PageDesc pageDesc) {
        List<SystemNotice> notices = systemNoticeManager.listApplicationNotice(
            topUnit, applicationId, sendType, noticeStatus, pageDesc);
        return PageQueryResult.createResult(notices, pageDesc);
    }

    @Operation(summary = "管理员删除通知", description = "管理员根据通知ID和用户代码删除通知")
    @DeleteMapping("/admin/delete/{noticeId}/{userCode}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", projectId = "applicationId",
            groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public void adminDeleteNotice(@PathVariable String noticeId,
                                   @PathVariable String userCode,
                                   @RequestParam String topUnit,
                                   @RequestParam String applicationId) {
        SystemNotice notice = systemNoticeManager.getSystemNoticeById(noticeId, userCode);
        if(StringUtils.equals(notice.getTopUnit(), topUnit)
                && StringUtils.equals(notice.getApplicationId(), applicationId)) {
            systemNoticeManager.deleteSystemNotice(noticeId, userCode);
        }
    }
}
