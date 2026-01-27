package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONArray;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.controller.ResourceBaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "接口管理", description = "接口的新建、维护、发布、模版创建")
@Controller
@RequestMapping("/dde/info")
public class OptApiInfoController extends ResourceBaseController {

    @Autowired
    private OptApiInfoManager optApiInfoManager;

    @Operation(summary = "获取租户api接口树，用于全局角色定义")
    @GetMapping("/apiTree/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "topUnit")
    public JSONArray listTopUntOptApiTrees(
            @Parameter(description = "租户ID", required = true) @PathVariable String topUnit) {
        return optApiInfoManager.listTopUntOptApiTrees(topUnit);
    }
}
