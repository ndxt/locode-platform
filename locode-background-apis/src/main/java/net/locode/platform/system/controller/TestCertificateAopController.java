package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dicitionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Tag(name = "教练工作室", description = "专门给老师（userType='C')准备的功能")
@Controller
@RequestMapping("/aop")
public class TestCertificateAopController extends BaseController {

    @Operation(summary = "新建私有题库，数据结构同课件")
    @PostMapping("/{userId}/{userName}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_MEMBER)
    public JSONObject testAOP(@RequestBody UserInfo currentUser,
                              @PathVariable String userId, @PathVariable String userName,
                              @BindParam String optType) {

        JSONObject json = JSONObject.from(currentUser);
        json.put("userId", userId);
        json.put("userName", userName);
        json.put("optType", optType);
        return json;
    }
}
