package net.locode.platform.system.service.impl;

import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.service.RolePowerManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service
public class RolePowerManagerImpl implements RolePowerManager {

    @Autowired
    private RolePowerDao rolePowerDao;
    @Autowired
    private RoleInfoDao roleInfoDao;
    @Autowired
    private UserRoleDao userRoleDao;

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

}
