package net.locode.platform.resource.controller;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.ResourceInfo;
import net.locode.platform.resource.service.ResourceInfoManager;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.io.File;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;

@Tag(name = "数据资源维护接口", description = "数据资源包括：数据库、文件服务器、消息队列、第三方服务等等")
@Controller
@RequestMapping("/res/service")
public class ResourceController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private ResourceInfoManager resourceInfoManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Operation(summary = "查询资源列表", description = "分页查询资源列表")
    @GetMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    public PageQueryResult<ResourceInfo> listResources(
            @Parameter(description = "租户ID", required = true) String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        filterMap.put("topUnit", topUnit);
        List<ResourceInfo> resources = resourceInfoManager.listResources(filterMap, pageDesc);
        return PageQueryResult.createResult(resources, pageDesc);
    }

    @Operation(summary = "获取资源详情", description = "根据资源ID获取资源详情")
    @GetMapping("/{resourceId}")
    @WrapUpResponseBody
    public ResourceInfo getResourceInfo(
            @Parameter(description = "资源ID", required = true) @PathVariable String resourceId,
            HttpServletRequest request) {
        ResourceInfo resourceInfo = resourceInfoManager.getResourceInfo(resourceId);
        if (resourceInfo == null) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantUser(resourceInfo.getTopUnit(), currentUser.getUserCode());
        return resourceInfo;
    }

    @Operation(summary = "新增资源", description = "创建新的资源信息")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "resourceInfo.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    public ResourceInfo createResourceInfo(
            @Parameter(description = "资源信息", required = true) @RequestBody ResourceInfo resourceInfo,
            HttpServletRequest request) {
        if (StringUtils.isBlank(resourceInfo.getResourceId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "资源代码不能为空");
        }
        if (resourceInfoManager.getResourceInfo(resourceInfo.getResourceId()) != null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "资源代码已存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        resourceInfo.setCreator(currentUser.getUserCode());
        resourceInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        resourceInfoManager.saveNewResource(resourceInfo);
        return resourceInfo;
    }

    @Operation(summary = "修改资源", description = "更新已有的资源信息")
    @PutMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "resourceInfo.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    public ResponseData updateResourceInfo(
            @Parameter(description = "资源信息", required = true) @RequestBody ResourceInfo resourceInfo,
            HttpServletRequest request) {
        if (StringUtils.isBlank(resourceInfo.getResourceId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "资源代码不能为空");
        }
        ResourceInfo dbResource = resourceInfoManager.getResourceInfo(resourceInfo.getResourceId());
        if (dbResource == null || !dbResource.getTopUnit().equals(resourceInfo.getTopUnit())) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request,
                            "ResourceInfo", resourceInfo.getResourceId()));
        }
        if (StringUtils.isBlank(resourceInfo.getPassword())) {
            resourceInfo.setPassword(dbResource.getPassword());
        }
        if (StringUtils.isBlank(resourceInfo.getResourceUrl())) {
            resourceInfo.setResourceUrl(dbResource.getResourceUrl());
        }
        if (StringUtils.isBlank(resourceInfo.getResourceType())) {
            resourceInfo.setResourceType(dbResource.getResourceType());
        }
        if (resourceInfo.getExtProps() == null) {
            resourceInfo.setExtProps(dbResource.getExtProps());
        }
        resourceInfo.setCreator(dbResource.getCreator());
        resourceInfo.setCreateTime(dbResource.getCreateTime());
        if (ResourceInfo.DATABASE.equals(resourceInfo.getResourceType())
                && (!StringUtils.equals(resourceInfo.getResourceUrl(), dbResource.getResourceUrl())
                || !StringUtils.equals(resourceInfo.getUsername(), dbResource.getUsername())
                || !StringUtils.equals(resourceInfo.getPassword(), dbResource.getPassword()))) {
            try {
                AbstractDBConnectPools.testConnect(resourceInfo);
            } catch (SQLException e) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR, e.getMessage());
            }
        }
        resourceInfoManager.updateResource(resourceInfo);
        if (ResourceInfo.DATABASE.equals(resourceInfo.getResourceType())) {
            AbstractDBConnectPools.refreshDataSource(resourceInfo);
        }
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除资源", description = "删除指定资源")
    @DeleteMapping("/{resourceId}")
    @WrapUpResponseBody
    public ResponseData deleteResourceInfo(
            @Parameter(description = "资源ID", required = true) @PathVariable String resourceId,
            HttpServletRequest request) {
        ResourceInfo resourceInfo = resourceInfoManager.getResourceInfo(resourceId);
        if (resourceInfo == null) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request,
                            "ResourceInfo", resourceId));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertResourceAdmin(resourceInfo.getTopUnit(), currentUser.getUserCode());
        resourceInfoManager.deleteResource(resourceId);
        if (ResourceInfo.DATABASE.equals(resourceInfo.getResourceType())) {
            AbstractDBConnectPools.delDataSource(resourceInfo);
        }
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "资源连接测试", description = "测试资源连接是否可用")
    @PostMapping("/testConnect")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "resourceInfo.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    public ResponseData testConnect(
            @Parameter(description = "资源信息", required = true) @RequestBody ResourceInfo resourceInfo) {
        if (StringUtils.isNotBlank(resourceInfo.getResourceId())) {
            ResourceInfo dbResource = resourceInfoManager.getResourceInfo(resourceInfo.getResourceId());
            if (dbResource != null) {
                if (StringUtils.isBlank(resourceInfo.getResourceUrl())) {
                    resourceInfo.setResourceUrl(dbResource.getResourceUrl());
                }
                if (StringUtils.isBlank(resourceInfo.getResourceType())) {
                    resourceInfo.setResourceType(dbResource.getResourceType());
                }
                if (StringUtils.isBlank(resourceInfo.getUsername())) {
                    resourceInfo.setUsername(dbResource.getUsername());
                }
                if (StringUtils.isBlank(resourceInfo.getPassword())) {
                    resourceInfo.setPassword(dbResource.getPassword());
                }
                if (resourceInfo.getExtProps() == null) {
                    resourceInfo.setExtProps(dbResource.getExtProps());
                }
            }
        }
        if (!ResourceInfo.DATABASE.equals(resourceInfo.getResourceType())) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR, "暂不支持该资源类型连接测试");
        }
        try {
            AbstractDBConnectPools.testConnect(resourceInfo);
            return ResponseData.makeSuccessResponse("连接测试成功");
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
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        if (resourceInfoManager.getResourceInfo(applicationId) != null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR,
                    "此应用已创建过文件数据库，不能再次创建!");
        }
        String fileDbDir = applicationProperties.getApp() == null ? null : applicationProperties.getApp().getFileDbDir();
        if (StringUtils.isBlank(fileDbDir)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR, "文件数据库目录未配置");
        }
        String dbPath = fileDbDir + File.separatorChar + "h2" + File.separatorChar + applicationId;
        String url = "jdbc:h2:file:" + dbPath;
        ResourceInfo resourceInfo = new ResourceInfo();
        resourceInfo.setResourceId(applicationId);
        resourceInfo.setResourceName(applicationInfo.getAppName() + "【内置文件数据库】");
        resourceInfo.setResourceType(ResourceInfo.DATABASE);
        resourceInfo.setResourceUrl(url);
        resourceInfo.setTopUnit(applicationInfo.getTopUnit());
        resourceInfo.setCreator(currentUser.getUserCode());
        resourceInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        resourceInfo.setUsername("sa");
        resourceInfo.setPassword("");
        try {
            AbstractDBConnectPools.testConnect(resourceInfo);
            resourceInfoManager.saveNewResource(resourceInfo);
            return ResponseData.makeResponseData(resourceInfo.getResourceId());
        } catch (SQLException e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR, e.getMessage());
        }
    }
}
