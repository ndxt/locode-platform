package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.SystemUserUnitFilterCalcContext;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.resource.po.RoleFormula;
import net.locode.platform.resource.service.RoleFormulaManager;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowWorkTeam;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowAssigneeResolver;
import net.locode.platform.workflow.service.RoleRelegateService;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import net.locode.platform.workflow.service.utils.UserUnitCalcEngine;
import org.apache.commons.collections4.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 工作流人员/机构解析服务实现：人员上下文构建、节点操作人/机构计算、任务授权校验。
 */
@Service
public class FlowAssigneeResolverImpl implements FlowAssigneeResolver {

    private static final Logger logger = LoggerFactory.getLogger(FlowAssigneeResolverImpl.class);

    @Autowired
    private RoleFormulaManager roleFormulaManager;

    @Autowired
    private RoleRelegateService roleRelegateService;

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Override
    public UserUnitFilterCalcContext createCalcUserUnitContext(FlowInstance flowInst,
                                                                NodeInstance preNodeInst,
                                                                String nodeToken,
                                                                NodeInfo nextOptNode,
                                                                FlowOptParamOptions options,
                                                                FlowVariableTranslate varTrans) {

        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(options.getTopUnit());
        context.setVarTrans(varTrans);
        //构建内置变量
        NodeInstance oldNodeInst = flowInst.findLastCompletedNodeInst(nextOptNode.getNodeId(), preNodeInst);
        // L 上一次运行到本节点的 用户和机构
        if (oldNodeInst != null) {
            context.addUnitParam("L", oldNodeInst.getUnitCode());
            context.addUserParam("L", oldNodeInst.getLastUpdator());
        }
        // P 前面一个节点的 用户和机构
        NodeInstance preNode = flowInst.getNearestOptNode(preNodeInst/*, nodeToken*/);
        if (preNode != null) {
            context.addUnitParam("P", preNode.getUnitCode());
            context.addUserParam("P", preNode.getUserCode());
        }
        // C 参数指定的，就是提交的人和机构
        String currUnitCode = options.getUnitCode();
        context.addUnitParam("C", currUnitCode);
        context.addUserParam("C", StringUtils.isBlank(options.getUserCode()) ? preNodeInst.getUserCode() : options.getUserCode());
        // F 流程的 用户 和 机构
        context.addUnitParam("F", flowInst.getUnitCode());
        context.addUserParam("F", flowInst.getUserCode());
        return context;
    }

    @Override
    public LeftRightPair<Set<String>, Set<String>> calcNodeUnitAndOperator(FlowInstance flowInst, NodeInstance preNodeInst,
                                                                            String nodeToken, NodeInfo nextOptNode, FlowOptParamOptions options, FlowVariableTranslate varTrans) {
        UserUnitFilterCalcContext context = createCalcUserUnitContext(flowInst,
                preNodeInst, nodeToken, nextOptNode, options, varTrans);
        return calcNodeUnitAndOperator(context, flowInst,
                nodeToken, nextOptNode, options, varTrans);
    }

    @Override
    public LeftRightPair<Set<String>, Set<String>> calcNodeUnitAndOperator(UserUnitFilterCalcContext context,
                                                                            FlowInstance flowInst, String nodeToken, NodeInfo nextOptNode,
                                                                            FlowOptParamOptions options, FlowVariableTranslate varTrans) {
        // 参数指定
        Set<String> nodeUnits = null;
        if (options.getNodeUnits() != null) {
            String nodeUnit = options.getNodeUnits().get(nextOptNode.getNodeId());
            if (StringUtils.isBlank(nodeUnit)) {
                nodeUnit = options.getNodeUnits().get(nextOptNode.getNodeCode());
            }
            if (StringUtils.isNotBlank(nodeUnit)) {
                nodeUnits = CollectionsOpt.createHashSet(nodeUnit);
            }
        }
        //调用机构引擎来计算 unitCode 如果指定机构就不计算
        if (CollectionUtils.isEmpty(nodeUnits) && StringUtils.isNotBlank(nextOptNode.getUnitExp())
                && !"null".equals(nextOptNode.getUnitExp())) {
            nodeUnits = UserUnitCalcEngine.calcUnitsByExp(context,
                    nextOptNode.getUnitExp());
        }

        if (CollectionUtils.isNotEmpty(nodeUnits)) {
            // 将 机构表达式
            context.addUnitParam("N", nodeUnits);
        }
        // 强制锁定用户 优先级最好
        if (options.isLockOptUser()) {
            String optUser = options.getWorkUserCode();
            if (StringUtils.isNotBlank(optUser)) {
                return new LeftRightPair<>(nodeUnits, CollectionsOpt.createHashSet(optUser));
            }
        }
        // 通过节点 映射
        Set<String> optUsers = null;
        if (options.getNodeOptUsers() != null) {
            optUsers = options.getNodeOptUsers().get(nextOptNode.getNodeId());
            if (optUsers != null && !optUsers.isEmpty()) {
                return new LeftRightPair<>(nodeUnits, optUsers);
            }
            optUsers = options.getNodeOptUsers().get(nextOptNode.getNodeCode());
            if (optUsers != null && !optUsers.isEmpty()) {
                return new LeftRightPair<>(nodeUnits, optUsers);
            }
        }
        // 流程引擎 权限体系
        if (SysUserFilterEngine.ROLE_TYPE_ENGINE.equalsIgnoreCase(nextOptNode.getRoleType())
                || SysUserFilterEngine.ROLE_TYPE_ENGINE_FORMULA.equalsIgnoreCase(nextOptNode.getRoleType())) {
            // 权限表达式
            String roleFormula = nextOptNode.getPowerExp();
            if (SysUserFilterEngine.ROLE_TYPE_ENGINE_FORMULA.equalsIgnoreCase(nextOptNode.getRoleType())) {
                RoleFormula rf = roleFormulaManager.getRoleFormulaByCode(nextOptNode.getRoleCode());
                if (rf != null) {
                    roleFormula = rf.getRoleFormula();
                }
            }
            //如果节点的角色类别为 权限引擎则要调用权限引擎来分配角色
            //根据权限表达式创建任务列表
            optUsers = UserUnitCalcEngine.calcOperators(context, roleFormula);
            if (optUsers == null || optUsers.isEmpty()) {
                logger.debug("权限引擎没有识别出符合表达式的操作人员：" + roleFormula + "，flow_inst_id:" + flowInst.getFlowInstId()
                        + ",node_inst_id:" + nextOptNode.getNodeId() + "；自动运行节点忽略这个信息。");
            }
        } else if (SysUserFilterEngine.ROLE_TYPE_ITEM.equalsIgnoreCase(nextOptNode.getRoleType())) {
            optUsers = new HashSet<>();
            List<FlowWorkTeam> users = varTrans.listTeamUserByRole(nextOptNode.getRoleCode());
            //nodeToken
            String currNodeToken = null;
            for (FlowWorkTeam u : users) {
                //匹配令牌
                if (Strings.CS.equals(currNodeToken, u.getRunToken())) {
                    optUsers.add(u.getUserCode());
                } else {
                    boolean chargeToken = Strings.CS.equals(nodeToken, u.getRunToken())
                            || currNodeToken == null || StringUtils.isBlank(currNodeToken)
                            || (nodeToken.startsWith(u.getRunToken())
                            && (!nodeToken.startsWith(currNodeToken) || u.getRunToken().length() > currNodeToken.length()));
                    if (chargeToken) {
                        optUsers.clear();
                        currNodeToken = u.getRunToken();
                        optUsers.add(u.getUserCode());
                    }
                }
            }
            //流程角色（审批角色）待测试
        } else/*gw xz ro(system)*/
            if (StringUtils.isNotBlank(nextOptNode.getRoleType())
                    && StringUtils.isNotBlank(nextOptNode.getRoleCode())) {
                String unitCode = CollectionUtils.isEmpty(nodeUnits) ? null : nodeUnits.iterator().next();
                optUsers = SysUserFilterEngine.getUsersByRoleAndUnit(context,
                        nextOptNode.getRoleType(), nextOptNode.getRoleCode(), unitCode);
            }
        return new LeftRightPair<>(nodeUnits, optUsers);
    }

    @Override
    public String checkTaskGrantor(NodeInstance nodeInst, String userCode) {
        if (Strings.CS.equals(userCode, nodeInst.getUserCode())) {
            return userCode;
        }
        //检验对应的授权信息
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) {
            return null;
        }
        int granted = roleRelegateService.checkGrantee(flowInst.getTopUnit(), nodeInst.getUserCode(),
            userCode, nodeInst.getUnitCode(), nodeInst.getRoleCode());
        if (granted > 0) {
            return nodeInst.getUserCode();
        } else {
            return null;
        }
    }

    @Override
    public Set<String> calcFormulaApprover(FlowInstance flowInst, NodeInstance preNodeInst,
                                           String formula) {
        if (StringUtils.isBlank(formula)) {
            return null;
        }
        String targetUser;
        String explicitUnit;
        String func;
        if (formula.startsWith(FORMULA_INITIATOR_PREFIX)) {
            targetUser = flowInst == null ? null : flowInst.getUserCode();
            explicitUnit = flowInst == null ? null : flowInst.getUnitCode();
            func = formula.substring(FORMULA_INITIATOR_PREFIX.length());
        } else if (formula.startsWith(FORMULA_PRE_APPROVER_PREFIX)) {
            // 上一办理人：上一节点实例的提交人，缺失时兜底其办理人
            targetUser = preNodeInst == null ? null
                    : StringUtils.defaultIfBlank(preNodeInst.getLastUpdator(), preNodeInst.getUserCode());
            explicitUnit = preNodeInst == null ? null : preNodeInst.getUnitCode();
            func = formula.substring(FORMULA_PRE_APPROVER_PREFIX.length());
        } else {
            return null;
        }
        if (StringUtils.isBlank(targetUser)) {
            if ("deptManager".equals(func)) throw departmentUnresolved();
            return null;
        }
        if ("deptManager".equals(func)) {
            if (flowInst == null || StringUtils.isBlank(flowInst.getTopUnit())) throw departmentUnresolved();
            SystemUserUnitFilterCalcContext ecc =
                    new SystemUserUnitFilterCalcContext(flowInst.getTopUnit());
            List<UserUnit> userUnits = ecc.listUserUnits(targetUser);
            if (userUnits == null) throw departmentUnresolved();
            List<UserUnit> memberships = userUnits.stream()
                    .filter(row -> row != null && targetUser.equals(row.getUserCode())
                            && flowInst.getTopUnit().equals(row.getTopUnit()))
                    .toList();
            String unitCode;
            if (StringUtils.isNotBlank(explicitUnit)) {
                if (!validDepartment(ecc, explicitUnit) || memberships.stream()
                        .noneMatch(row -> explicitUnit.equals(row.getUnitCode()))) throw departmentUnresolved();
                unitCode = explicitUnit;
            } else {
                Set<String> workingUnits = new HashSet<>();
                for (UserUnit row : memberships) {
                    if ("F".equals(row.getRelType()) && validDepartment(ecc, row.getUnitCode())) {
                        workingUnits.add(row.getUnitCode());
                    }
                }
                if (workingUnits.size() != 1) throw departmentUnresolved();
                unitCode = workingUnits.iterator().next();
            }
            if (StringUtils.isBlank(ecc.getUserUnitRank(targetUser, unitCode))) throw departmentUnresolved();
            Set<String> managers = SysUserFilterEngine.calcUnitLeaderByUser(flowInst.getTopUnit(), targetUser, unitCode);
            if (managers == null || managers.isEmpty()) throw departmentUnresolved();
            return managers;
        }
        if ("leader".equals(func)) {
            // 逐级向上所有主管（含部门、上级部门）
            return SysUserFilterEngine.calcAllLeaderByUser(flowInst.getTopUnit(), targetUser);
        }
        logger.warn("未知审批人员公式：{}（合法形态 initiator./preApprover. + deptManager/leader）。", formula);
        return null;
    }

    private boolean validDepartment(UserUnitFilterCalcContext context, String unitCode) {
        if (StringUtils.isBlank(unitCode)) return false;
        UnitInfo unit = context.getUnitInfoByCode(unitCode);
        return unit != null && unitCode.equals(unit.getUnitCode())
                && context.getTopUnit().equals(unit.getTopUnit()) && "T".equals(unit.getUnitStatus());
    }

    private ObjectException departmentUnresolved() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.approver_department_unresolved"));
    }
}
