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
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

/**
 * 用户组册、新建用户、用户信息修改、用户敏感（密码、手机号、邮箱）修改、 用户申请加入租户、用户注销
 * 新建机构、修改机构、删除机构、机构下添加用户、邀请用户加入机构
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
}
