package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.TenantMemberApply;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.PersonalSettingManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * @author codefan@sina.com
 * 用户针对 某个应用的设置信息，保存在服务端
 */

@Tag(name = "应用设置接口", description = "用户可以在服务端存储针对这应用的设置信息，设置信息有一个json保存内容由客户端定义")
@Controller
@RequestMapping("/sys/personal")
public class PersonalSettingController extends BaseController {

    @Autowired
    private PersonalSettingManager personalSettingManager;

    @Operation(
        summary = "获取当前用户应用设置信息",
        description = "根据应用ID获取当前登录用户在该应用下的个人设置信息，设置信息以JSON格式存储"
    )
    @ApiResponses(value = {
        @ApiResponse(responseCode = "200", description = "成功获取用户设置信息",
            content = @Content(mediaType = "application/json",
                schema = @Schema(implementation = JSONObject.class),
                examples = @ExampleObject(value = "{\"theme\":\"dark\",\"language\":\"zh-CN\",\"notifications\":true}"))),
        @ApiResponse(responseCode = "404", description = "应用不存在"),
        @ApiResponse(responseCode = "403", description = "用户无权限访问该应用")
    })
    @RequestMapping(value = "/appSet/{applicationId}", method = RequestMethod.GET)
    @WrapUpResponseBody
    public JSONObject currentAppSetting(
        @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
        @PathVariable String applicationId,
        HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return personalSettingManager.getUserAppSetUp(userInfo.getUserCode(), applicationId);
    }

    @Operation(
        summary = "设置当前用户应用设置信息",
        description = "保存或更新当前登录用户在指定应用下的个人设置信息，设置信息会覆盖原有数据"
    )
    @RequestMapping(value = "/appSet/{applicationId}", method = RequestMethod.POST)
    @WrapUpResponseBody
    public void updateAppSetting(
        @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
        @PathVariable String applicationId,
        @Parameter(description = "用户设置信息，JSON格式的配置数据", required = true,
            content = @Content(mediaType = "application/json",
                examples = @ExampleObject(value = "{\"theme\":\"light\",\"language\":\"en-US\",\"notifications\":false,\"pageSize\":20}")))
        @RequestBody JSONObject userSetUp,
        HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        personalSettingManager.saveUserAppSetUp(userInfo.getUserCode(), applicationId, userSetUp);
    }

    //-----------------------------绑定相关接口------------------------------------------------------------------
    @Operation(summary = "绑定设备|客户端", description = "将用户与指定设备进行绑定，支持PC、手机等设备类型")
    @PostMapping(value = "/bindClient")
    @WrapUpResponseBody
    @CertificateFilter
    public void bindClient(
            @Parameter(description = "设备类型，如PC、CP(手机)等", required = true, example = "PC")
            @RequestParam String deviceType,
            @Parameter(description = "设备ID或设备串号", required = true, example = "device001")
            @RequestParam String deviceId,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        personalSettingManager.bindClient(userInfo.getUserCode(), deviceType, deviceId);
    }

    @Operation(summary = "解绑设备|客户端", description = "解除用户与指定设备的绑定关系")
    @PostMapping(value = "/unbindClient")
    @WrapUpResponseBody
    @CertificateFilter
    public void unbindClient(
            @Parameter(description = "设备类型，如PC、CP(手机)等", required = true, example = "PC")
            @RequestParam String deviceType,
            @Parameter(description = "设备ID或设备串号", required = true, example = "device001")
            @RequestParam String deviceId,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        personalSettingManager.unbindClient(userInfo.getUserCode(), deviceType, deviceId);
    }

    @Operation(summary = "获取用户绑定信息", description = "获取当前用户的所有绑定信息，包括设备和第三方账号")
    @GetMapping(value = "/bindInfos")
    @WrapUpResponseBody
    @CertificateFilter
    public List<UserBindInfo> getUserBindInfos(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return personalSettingManager.getUserBindInfos(userInfo.getUserCode());
    }

    /*---------------------------社区功能------------------------------------------
     * 社区功能只有自行创建的租户才能使用，系统创建的租户不能使用下面的功能
    --*/

    @Operation(summary = "查询用户申请和邀请信息", description = "查询当前用户的租户申请信息和租户邀请信息")
    @GetMapping(value = "/applyList")
    @WrapUpResponseBody
    @CertificateFilter
    public List<TenantMemberApply> listUserApplyJoinTenant(
            @Parameter(description = "申请类型：U-用户申请加入租户，T-租户邀请用户", example = "U")
            @RequestParam String applyType,
            @Parameter(description = "申请状态：A-申请中，C-已接受，R-已拒绝，D-已撤销", example = "A")
            @RequestParam(required = false) String applyState,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return personalSettingManager.listUserApplyJoinTenant(userInfo.getUserCode(), applyType, applyState);
    }

    @Operation(summary = "创建个人租户", description = "个人只能创建一个租户，如果名下已经有租户不能再次创建")
    @PostMapping(value = "/createTenant")
    @WrapUpResponseBody
    @CertificateFilter
    public void crateTenant(@RequestBody TenantInfo tenantInfo, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        //assert ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType());
        tenantInfo.setOwnUser(userInfo.getUserCode());
        tenantInfo.setCreator(userInfo.getUserCode());
        personalSettingManager.createUserTenant(tenantInfo);
    }

    @Operation(summary = "申请加入租户", description = "输入租户ID：topUnit，和申请理由")
    @PostMapping(value = "/applyJoinTenant")
    @WrapUpResponseBody
    @CertificateFilter
    public void applyJoinTenant(@RequestBody TenantMemberApply tenantMemberApply, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        //assert ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType());
        tenantMemberApply.setUserCode(userInfo.getUserCode());
        tenantMemberApply.setInviterUserCode(userInfo.getUserCode());
        personalSettingManager.applyJoinTenant(tenantMemberApply);
    }

    @Operation(summary = "撤销加入租户申请", description = "撤销加入租户申请，在租户管理员审批前可以撤销")
    @PostMapping(value = "/cancelJoinTenant")
    @WrapUpResponseBody
    @CertificateFilter
    public void cancelApplyJoinTenant(@RequestBody TenantMemberApply tenantMemberApply, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        tenantMemberApply.setUserCode(userInfo.getUserCode());
        personalSettingManager.cancelApplyJoinTenant(tenantMemberApply);
    }

    @Operation(summary = "接受/拒绝租户邀请", description = "回复租户邀请，isAccept为true表示接受，false表示拒绝")
    @PutMapping(value = "/replyTenant")
    @WrapUpResponseBody
    @CertificateFilter
    public void replyJoinTenant(
            @RequestBody TenantMemberApply tenantMemberApply,
            @Parameter(description = "是否接受邀请", required = true, example = "true")
            @RequestParam boolean isAccept,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        tenantMemberApply.setUserCode(userInfo.getUserCode());
        personalSettingManager.replyTenantInvite(tenantMemberApply, isAccept);
    }

   /* @Operation(summary = "退出租户", description = "退出指定租户，解除用户与租户的关联关系")
    @DeleteMapping(value = "/exitTenant")
    @WrapUpResponseBody
    @CertificateFilter
    public void exitTenant(
            @Parameter(description = "租户代码", required = true, example = "tenant001")
            @RequestParam String topUnit,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        assert ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType());
        TenantMemberApply tenantMemberApply = new TenantMemberApply();
        tenantMemberApply.setUserCode(userInfo.getUserCode());
        tenantMemberApply.setTopUnit(topUnit);
        personalSettingManager.cancelApplyJoinTenant(tenantMemberApply);
    }*/

}
