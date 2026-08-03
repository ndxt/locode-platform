package net.locode.platform.workflow.controller;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import org.apache.commons.lang3.StringUtils;

public abstract class FlowOptAuthUtil {

    private FlowOptAuthUtil() {
    }

    private static void assertPermission(String topUnit, String applicationId,
                                         HttpServletRequest request, boolean requireAdmin) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if (requireAdmin) {
            SecurityMetadata.assertAdminOrDeveloper(topUnit, applicationId, currentUser.getUserCode());
        } else {
            SecurityMetadata.assertTenantUser(topUnit, currentUser.getUserCode());
        }
    }

    public static ApplicationInfo assertApplication(ApplicationManager applicationManager, String applicationId,
                                                    HttpServletRequest request, boolean requireAdmin) {
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.application_id_blank"));
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.application_not_found"));
        }
        assertPermission(applicationInfo.getTopUnit(), applicationInfo.getApplicationId(), request, requireAdmin);
        return applicationInfo;
    }

    public static ModuleInfo assertModule(ModuleManager moduleManager, ApplicationManager applicationManager,
                                          String moduleId, HttpServletRequest request, boolean requireAdmin) {
        ModuleInfo moduleInfo = moduleManager.getModuleById(moduleId);
        if (moduleInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.module_not_found"));
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.application_not_found"));
        }
        assertPermission(applicationInfo.getTopUnit(), moduleInfo.getApplicationId(), request, requireAdmin);
        if (StringUtils.isBlank(moduleInfo.getApplicationId())) {
            moduleInfo.setApplicationId(applicationInfo.getApplicationId());
        }
        return moduleInfo;
    }

    public static FlowInfo assertFlow(FlowDefine flowDefine, String flowCode, HttpServletRequest request,
                                      boolean requireAdmin, String notFoundMessage) {
        FlowInfo flowInfo = flowDefine.getFlowInfo(flowCode, 0);
        if (flowInfo == null) {
            flowInfo = flowDefine.getLastVersionFlowInfo(flowCode);
        }
        if (flowInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                StringUtils.defaultIfBlank(notFoundMessage, I18nSupport.getMessage("error.604.flow_not_found")));
        }
        assertPermission(flowInfo.getTopUnit(), flowInfo.getApplicationId(), request, requireAdmin);
        return flowInfo;
    }

    public static FlowInstance assertFlowInstance(FlowRuntimeQueryService flowRuntimeQueryService, String flowInstId,
                                                  HttpServletRequest request, boolean requireAdmin) {
        FlowInstance flowInst = flowRuntimeQueryService.getFlowInstById(flowInstId);
        if (flowInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.flow_instance_not_found"));
        }
        assertPermission(flowInst.getTopUnit(), flowInst.getApplicationId(), request, requireAdmin);
        return flowInst;
    }

    public static FlowInstance assertFlowInstanceByNode(FlowRuntimeQueryService flowRuntimeQueryService, String nodeInstId,
                                                        HttpServletRequest request, boolean requireAdmin) {
        NodeInstance nodeInst = flowRuntimeQueryService.getNodeInstById(nodeInstId);
        if (nodeInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.node_instance_not_found"));
        }
        return assertFlowInstance(flowRuntimeQueryService, nodeInst.getFlowInstId(), request, requireAdmin);
    }

    public static void assertAndLogApplication(ApplicationManager applicationManager,
                                               String applicationId, HttpServletRequest request, boolean requireAdmin,
                                               String logModule, String logMethod, String logContent) {
        ApplicationInfo applicationInfo = assertApplication(applicationManager, applicationId, request, requireAdmin);
        OperationLogCenter.log(OperationLog.create()
            .module(logModule).method(logMethod)
            .user(SessionDataUtils.getSessionUserCode(request))
            .topUnit(applicationInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content(logContent));
    }

    public static void assertAndLogModule(ModuleManager moduleManager, ApplicationManager applicationManager,
                                          String moduleId, HttpServletRequest request, boolean requireAdmin,
                                          String logModule, String logMethod, String logContent) {
        ModuleInfo moduleInfo = assertModule(moduleManager, applicationManager, moduleId, request, requireAdmin);
        ApplicationInfo appInfo = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
        String topUnit = appInfo != null ? appInfo.getTopUnit() : null;
        OperationLogCenter.log(OperationLog.create()
            .module(logModule).method(logMethod)
            .user(SessionDataUtils.getSessionUserCode(request))
            .topUnit(topUnit)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content(logContent));
    }

    public static FlowInfo assertAndLogFlow(FlowDefine flowDefine, String flowCode,
                                        HttpServletRequest request, boolean requireAdmin, String notFoundMessage,
                                        String logModule, String logMethod, String logContent) {
        FlowInfo flowInfo = assertFlow(flowDefine, flowCode, request, requireAdmin, notFoundMessage);
        OperationLogCenter.log(OperationLog.create()
            .module(logModule).method(logMethod)
            .user(SessionDataUtils.getSessionUserCode(request))
            .topUnit(flowInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content(logContent));
        return flowInfo;
    }

    public static FlowInstance assertAndLogFlowInstance(FlowRuntimeQueryService flowRuntimeQueryService, String flowInstId,
                                                        HttpServletRequest request, boolean requireAdmin,
                                                        String logModule, String logMethod, String logContent) {
        FlowInstance flowInst = assertFlowInstance(flowRuntimeQueryService, flowInstId, request, requireAdmin);
        OperationLogCenter.log(OperationLog.create()
            .module(logModule).method(logMethod)
            .user(SessionDataUtils.getSessionUserCode(request))
            .topUnit(flowInst.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content(logContent));
        return flowInst;
    }

    public static FlowInstance assertAndLogFlowInstanceByNode(FlowRuntimeQueryService flowRuntimeQueryService, String nodeInstId,
                                                              HttpServletRequest request, boolean requireAdmin,
                                                              String logModule, String logMethod, String logContent) {
        NodeInstance nodeInst = flowRuntimeQueryService.getNodeInstById(nodeInstId);
        if (nodeInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.node_instance_not_found"));
        }
        return assertAndLogFlowInstance(flowRuntimeQueryService, nodeInst.getFlowInstId(), request, requireAdmin,
            logModule, logMethod, logContent);
    }
}
