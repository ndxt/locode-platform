package net.locode.platform.system.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 权限管理接口
 * 对应老系统的 RoleInfoController 和 UserRoleController
 * @author codefan@sina.com
 */
@Tag(name = "权限管理接口", description = "新建角色、修改角色、删除角色、给用户添加橘色")
@Controller
@RequestMapping("/power")
public class PowerController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    // TODO 权限管理接口

    // 新建角色

    // 删除角色

    // 修改角色

    // 修改角色权限

    // 查询角色 -- 租户、应用

    // 查询某特定接口相关的角色

    // 查询角色关联的用户

    // 在角色中添加权限

    // 在角色中删除权限

    // 给用户添加角色

    // 给用户删除角色

    // 查询用户关联角色

    // 删除用户所有角色

    // 获取用户所有权限 -- 某个租户下的，这个接口 转移到 auth中

    // 查询用户在哪些应用中有权限（角色）
}
