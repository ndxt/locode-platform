package net.locode.platform.workflow.service.impl;

import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.SystemUserUnitFilterCalcContext;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.workflow.service.FlowDefinitionMetadataService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.Map;

/**
 * 流程定义设计器元数据服务实现：从 FlowDefineImpl 拆出，方法均为只读字典查询。
 */
@Service
@Transactional(readOnly = true)
public class FlowDefinitionMetadataServiceImpl implements FlowDefinitionMetadataService {

    @Autowired
    private RoleFormulaDao roleFormulaDao;

    @Override
    public Map<String, String> listAllOptType() {
        Map<String, String> optType = new HashMap<>();
        optType.put("A", I18nSupport.getMessage("workflow.opt.type.A"));
        optType.put("B", I18nSupport.getMessage("workflow.opt.type.B"));
        optType.put("C", I18nSupport.getMessage("workflow.opt.type.C"));
        optType.put("D", I18nSupport.getMessage("workflow.opt.type.D"));
        optType.put("S", I18nSupport.getMessage("workflow.opt.type.S"));
        return optType;
    }

    @Override
    public Map<String, String> listAllNodeType() {
        Map<String, String> nodeType = new HashMap<>();
        nodeType.put("A", I18nSupport.getMessage("workflow.node.type.A"));
        nodeType.put("C", I18nSupport.getMessage("workflow.node.type.C"));
        nodeType.put("R", I18nSupport.getMessage("workflow.node.type.R"));
        nodeType.put("F", I18nSupport.getMessage("workflow.node.type.F"));
        return nodeType;
    }

    @Override
    public Map<String, String> listRoleType() {
        Map<String, String> roleTypes = new HashMap<>();
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_GW, I18nSupport.getMessage("workflow.role.type.gw"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_XZ, I18nSupport.getMessage("workflow.role.type.xz"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_ITEM, I18nSupport.getMessage("workflow.role.type.bj"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_SYSTEM, I18nSupport.getMessage("workflow.role.type.ro"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_ENGINE, I18nSupport.getMessage("workflow.role.type.en"));
        roleTypes.put(SysUserFilterEngine.ROLE_TYPE_ENGINE_FORMULA, I18nSupport.getMessage("workflow.role.type.sf"));
        return roleTypes;
    }

    @Override
    public Map<String, Map<String, String>> listAllRole(String topUnit) {
        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(topUnit);
        Map<String, Map<String, String>> roleList = new HashMap<>();
        roleList.put(SysUserFilterEngine.ROLE_TYPE_GW, context.listAllStation());
        roleList.put(SysUserFilterEngine.ROLE_TYPE_XZ, context.listAllRank());
        roleList.put(SysUserFilterEngine.ROLE_TYPE_ENGINE_FORMULA, roleFormulaDao.listRoleFormulaMap(topUnit));
        return roleList;
    }

    @Override
    public Map<String, String> listRoleByType(String stype, String topUnit) {
        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(topUnit);
        if (SysUserFilterEngine.ROLE_TYPE_GW.equalsIgnoreCase(stype)) {
            return context.listAllStation();
        } else if (SysUserFilterEngine.ROLE_TYPE_XZ.equalsIgnoreCase(stype)) {
            return context.listAllRank();
        } else if (SysUserFilterEngine.ROLE_TYPE_ENGINE_FORMULA.equalsIgnoreCase(stype)) {
            return roleFormulaDao.listRoleFormulaMap(topUnit);
        } else {
            return null;
        }
    }

    @Override
    public Map<String, String> listInsideUnitExp() {
        Map<String, String> optType = new HashMap<>();
        optType.put("D(P)", I18nSupport.getMessage("workflow.unit.expr.dp"));
        optType.put("D(F)", I18nSupport.getMessage("workflow.unit.expr.df"));
        optType.put("D(C)", I18nSupport.getMessage("workflow.unit.expr.dc"));
        optType.put("D(cursor)", I18nSupport.getMessage("workflow.unit.expr.cursor"));
        optType.put("S(D(L),D(U))", I18nSupport.getMessage("workflow.unit.expr.sdldu"));
        return optType;
    }
}
