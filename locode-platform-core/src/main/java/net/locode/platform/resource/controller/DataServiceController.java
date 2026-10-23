package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.DataServiceManager;
import net.locode.platform.resource.service.impl.BuiltInH2DatabaseLocator;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Tag(name = "数据资源维护接口", description = "数据资源包括：数据库、文件服务器、消息队列、第三方服务等等")
@Controller
@RequestMapping("/res/service")
public class DataServiceController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private DataServiceManager dataServiceManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private ApplicationResourcesManager applicationResourcesManager;

    @Autowired
    private BuiltInH2DatabaseLocator builtInH2DatabaseLocator;

    @Autowired
    private net.locode.platform.resource.service.ProjectResourceWriteManager projectResourceWrites;

    @Operation(summary = "读取共享数据库资源的项目写入代数", description = "编辑开始时冻结；写入不得获取新代数重标旧请求")
    @GetMapping("/{serviceId}/write-state")
    @WrapUpResponseBody
    public JSONObject readWriteState(@PathVariable String serviceId, HttpServletRequest request) {
        return projectResourceWrites.readState(serviceId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "查询资源列表", description = "分页查询资源列表")
    @GetMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public PageQueryResult<DataService> listResources(
            @Parameter(description = "租户ID", required = true) String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        filterMap.put("topUnit", topUnit);
        List<DataService> resources = dataServiceManager.listResources(filterMap, pageDesc);
        return PageQueryResult.createResult(resources, pageDesc);
    }

    @Operation(summary = "获取资源详情", description = "根据资源ID获取资源详情")
    @GetMapping("/{resourceId}")
    @WrapUpResponseBody
    public DataService getDataService(
            @Parameter(description = "资源ID", required = true) @PathVariable String resourceId,
            HttpServletRequest request) {
        DataService dataService = dataServiceManager.getDataService(resourceId);
        if (dataService == null) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantUser(dataService.getTopUnit(), currentUser.getUserCode());
        return dataService;
    }

    @Operation(summary = "新增资源", description = "创建新的资源信息")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "dataService.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    public DataService createDataService(
            @Parameter(description = "资源信息", required = true) @RequestBody DataService dataService,
            HttpServletRequest request) {
        if (StringUtils.isNotBlank(dataService.getServiceId())) {
            if (dataServiceManager.getDataService(dataService.getServiceId()) != null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.702.resource_code_exists"));
            }
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        dataService.setCreator(currentUser.getUserCode());
        dataService.setCreateTime(DatetimeOpt.currentUtilDate());
        dataServiceManager.saveNewService(dataService);
        return dataService;
    }

    @Operation(summary = "修改资源", description = "更新已有的资源信息")
    @PutMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "dataService.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    public ResponseData updateDataService(
            @Parameter(description = "资源信息", required = true) @RequestBody DataService dataService,
            HttpServletRequest request) {
        if (StringUtils.isBlank(dataService.getServiceId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.resource_code_required"));
        }
        DataService dbResource = dataServiceManager.getDataService(dataService.getServiceId());
        if (dbResource == null || !dbResource.getTopUnit().equals(dataService.getTopUnit())) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request,
                            "DataService", dataService.getServiceId()));
        }
        if (StringUtils.isBlank(dataService.getPassword())) {
            dataService.setPassword(dbResource.getPassword());
        }
        if (StringUtils.isBlank(dataService.getServiceUrl())) {
            dataService.setServiceUrl(dbResource.getServiceUrl());
        }
        if (StringUtils.isBlank(dataService.getServiceType())) {
            dataService.setServiceType(dbResource.getServiceType());
        }
        if (dataService.getExtProps() == null) {
            dataService.setExtProps(dbResource.getExtProps());
        }
        dataService.setCreator(dbResource.getCreator());
        dataService.setCreateTime(dbResource.getCreateTime());
        boolean resourceConfigChanged = !Objects.equals(dataService.getServiceType(), dbResource.getServiceType())
                || !Objects.equals(dataService.getServiceUrl(), dbResource.getServiceUrl())
                || !Objects.equals(dataService.getUsername(), dbResource.getUsername())
                || !Objects.equals(dataService.getPassword(), dbResource.getPassword())
                || !Objects.equals(dataService.getExtProps(), dbResource.getExtProps());
        if (DataService.TYPE_DATABASE.equals(dataService.getServiceType())
                && resourceConfigChanged) {
            try {
                AbstractDBConnectPools.testConnect(dataService);
            } catch (SQLException e) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR, e.getMessage());
            }
        }
        dataServiceManager.updateService(dataService);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除资源", description = "删除指定资源")
    @DeleteMapping("/{resourceId}")
    @WrapUpResponseBody
    public ResponseData deleteDataService(
            @Parameter(description = "资源ID", required = true) @PathVariable String resourceId,
            HttpServletRequest request) {
        DataService dataService = dataServiceManager.getDataService(resourceId);
        if (dataService == null) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request,
                            "DataService", resourceId));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertResourceAdmin(dataService.getTopUnit(), currentUser.getUserCode());
        dataServiceManager.deleteService(resourceId);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "资源连接测试", description = "测试资源连接是否可用")
    @PostMapping("/testConnect")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "dataService.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    public ResponseData testConnect(
            @Parameter(description = "资源信息", required = true) @RequestBody DataService dataService) {
        if (StringUtils.isNotBlank(dataService.getServiceId())) {
            DataService dbResource = dataServiceManager.getDataService(dataService.getServiceId());
            if (dbResource != null) {
                if (StringUtils.isBlank(dataService.getServiceUrl())) {
                    dataService.setServiceUrl(dbResource.getServiceUrl());
                }
                if (StringUtils.isBlank(dataService.getServiceType())) {
                    dataService.setServiceType(dbResource.getServiceType());
                }
                if (StringUtils.isBlank(dataService.getUsername())) {
                    dataService.setUsername(dbResource.getUsername());
                }
                if (StringUtils.isBlank(dataService.getPassword())) {
                    dataService.setPassword(dbResource.getPassword());
                }
                if (dataService.getExtProps() == null) {
                    dataService.setExtProps(dbResource.getExtProps());
                }
            }
        }
        if (!DataService.TYPE_DATABASE.equals(dataService.getServiceType())) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR,
                    I18nSupport.getMessage("error.611.unsupported_resource_type_test"));
        }
        try {
            AbstractDBConnectPools.testConnect(dataService);
            return ResponseData.makeSuccessResponse(I18nSupport.getMessage("info.200.connect_test_success"));
        } catch (SQLException e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR, e.getMessage());
        }
    }

    @Operation(summary = "创建文件数据库", description = "为应用创建内置文件数据库(H2)")
    @PostMapping("/createH2/{applicationId}")
    @WrapUpResponseBody
    public ResponseData createH2Database(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            HttpServletRequest request) {
        String expectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.application_not_found"));
        }
        String h2DbId = applicationId+"_H2"; //更改为urlsafe
        if (!"T".equals(applicationInfo.getAppStatus())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.application_deleted_or_unavailable"));
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        SecurityMetadata.assertResourceAdmin(applicationInfo.getTopUnit(), currentUser.getUserCode());
        if (applicationInfo.getGeneration() == null || !expectedGeneration.equals(Long.toString(applicationInfo.getGeneration()))) {
            String message = I18nSupport.getMessage("error.project_write.generation_changed");
            throw new ObjectException(JSONObject.of("status", "rejected", "code", "PROJECT_GENERATION_CHANGED", "message", message, "retryable", false),
                    ObjectException.DATA_VALIDATE_ERROR, message);
        }
        if (dataServiceManager.getDataService(h2DbId) != null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR,
                    I18nSupport.getMessage("error.611.h2_database_already_created"));
        }
        String fileDbDir = applicationProperties.getApp() == null ? null : applicationProperties.getApp().getFileDbDir();
        if (StringUtils.isBlank(fileDbDir)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR,
                    I18nSupport.getMessage("error.611.file_db_dir_not_configured"));
        }
        String url = builtInH2DatabaseLocator.buildDatabaseUrl(applicationId);
        DataService dataService = new DataService();
        dataService.setServiceId(h2DbId);
        dataService.setServiceName(applicationInfo.getAppName() + "【内置文件数据库】");
        dataService.setServiceType(DataService.TYPE_DATABASE);
        dataService.setServiceUrl(url);
        dataService.setTopUnit(applicationInfo.getTopUnit());
        dataService.setCreator(currentUser.getUserCode());
        dataService.setCreateTime(DatetimeOpt.currentUtilDate());
        dataService.setUsername("sa");
        dataService.setPassword("");
        try {
            AbstractDBConnectPools.testConnect(dataService);
            dataServiceManager.saveNewService(dataService);
            //将数据资源和应用关联
            ApplicationResources applicationResources = new ApplicationResources();
            applicationResources.setApplicationId(applicationId);
            applicationResources.setResourceId(h2DbId);
            applicationResources.setResourceType("1");
            applicationResources.setAssociationType("W");
            // Physical H2 creation is an external side effect. Only platform binding/design work takes the App lock;
            // it rechecks this original generation and can reject a concurrent version change without undoing the file.
            applicationResourcesManager.configureApplicationResources(applicationResources, expectedGeneration, currentUser);
            return ResponseData.makeResponseData(dataService.getServiceId());
        } catch (SQLException e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR, e.getMessage());
        }
    }
}
