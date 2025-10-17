package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dicitionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

/**
 * 用户组册、新建用户、用户信息修改、用户敏感（密码、手机号、邮箱）修改、 用户申请加入租户、用户注销
 * 新建机构、修改机构、删除机构、机构下添加用户、邀请用户加入机构
 * 对应老系统的 UnitInfoController 和 UserUnitController
 * @author codefan@sina.com
 */
@Tag(name = "组织架构管理接口", description = "用于用户、机构和用户与机构关系管理")
@Controller
@RequestMapping("/org")
public class OrganizeController extends BaseController {

    @Operation(summary = "测试 CertificateFilter")
    @PostMapping("/{userId}/{userName}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_MEMBER, topUnit = "topUnit")
    public JSONObject testAOP(@RequestBody UserInfo currentUser,
                              @PathVariable String userId, @PathVariable String userName,
                              @BindParam String topUnit, HttpServletRequest request) {

        JSONObject json = JSONObject.from(currentUser);
        json.put("userId", userId);
        json.put("userName", userName);
        json.put("optType", topUnit);
        return json;
    }

    //TODO 组织机构管理接口

    // 查询所有机构信息 - 根据管理权限查询 - 以树状结构返回

    // 查询所有机构信息 - 以顶层机构查询 - 以树状结构返回

    // 查询机构人员 -  参数是否包括下级机构人员

    // 新建机构

    // 修改机构

    // 删除机构

    // 机构下添加用户

    // 修改机构人员关系

    // 查询用户所有的机构

    // 邀请用户加入机构

    // 删除机构人员
    /**
     * 删除用户机构关联信息 userUnit
     */
    @Operation(summary = "删除用户机构关联信息", description = "删除指定用户的机构关联信息")
    @PostMapping(value = "/delete/userUnit")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "userUnit.topUnit")
    public void deleteUserUnit(@RequestBody UserUnit userUnit) {
        // TODO 实现删除用户机构关联信息的逻辑
    }

    // 审核加入的用户 - 注册用户加入租户审核
}
