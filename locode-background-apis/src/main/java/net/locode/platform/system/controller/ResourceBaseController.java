package net.locode.platform.system.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.utils.ResourceLock;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;


public abstract class ResourceBaseController extends BaseController {

    @Operation(summary =  "锁定资源", description = "锁定资源")
    @Parameter(name = "resourceId", description = "资源ID（页面ID，工作流id，API id", required = true)
    @PostMapping("/lock/{resourceId}")
    @WrapUpResponseBody
    public String lockResource(@PathVariable String resourceId, String topUnit, HttpServletRequest request){
        String currentUserCode = SessionDataUtils.assertGetSessionUserCode(request);
        ResourceLock.lockResource(topUnit, resourceId, currentUserCode);
        return "用户：" + currentUserCode + "成功的锁定了资源" + resourceId;
    }


    @Operation(summary =  "释放资源", description = "释放资源")
    @Parameter(name = "resourceId", description = "资源ID（页面ID，工作流id，API id", required = true)
    @PostMapping("/release/{resourceId}")
    @WrapUpResponseBody
    public void releaseResource(@PathVariable String resourceId, HttpServletRequest request){
        String currentUserCode = SessionDataUtils.assertGetSessionUserCode(request);
        ResourceLock.releaseLock(resourceId, currentUserCode);
    }

    @Operation(summary =  "释放用户资源", description = "释放用户资源")
    @PostMapping("/releaseUser")
    @WrapUpResponseBody
    public void releaseAllResourceByUser(HttpServletRequest request){
        String currentUserCode = SessionDataUtils.assertGetSessionUserCode(request);
        ResourceLock.releaseAll(currentUserCode);
    }
}
