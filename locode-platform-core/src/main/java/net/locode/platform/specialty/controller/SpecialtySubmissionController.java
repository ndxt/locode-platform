package net.locode.platform.specialty.controller;

import com.alibaba.fastjson2.JSONObject;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.service.SpecialtyAccessPolicy;
import net.locode.platform.specialty.service.SpecialtySubmissionManager;
import net.locode.platform.specialty.service.impl.SpecialtyContent;
import net.locode.platform.system.po.UserInfo;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Controller
@Tag(name = "项目领域知识申请")
@RequestMapping("/specialty/submissions")
public class SpecialtySubmissionController extends BaseController {
    @Autowired private SpecialtyAccessPolicy access;
    @Autowired private SpecialtySubmissionManager submissions;

    @ModelAttribute
    public void preventPrivateCaching(HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
    }

    @GetMapping("/application/{app}")
    @WrapUpResponseBody
    @Operation(summary = "查看本项目最近投稿、发行资格及已通过轮次")
    public JSONObject application(
            @PathVariable String app,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize,
            HttpServletRequest request) {
        return submissions.application(app, page, pageSize, projectUser(request));
    }

    @GetMapping("/application/{app}/linked")
    @WrapUpResponseBody
    @Operation(summary = "读取本项目历次投稿关联的现行公开知识")
    public JSONObject linked(@PathVariable String app, HttpServletRequest request) {
        return submissions.linked(app, projectUser(request));
    }

    @GetMapping("/application/{app}/{id}")
    @WrapUpResponseBody
    @Operation(summary = "查看本项目投稿和逐项结果")
    public JSONObject projectDetail(
            @PathVariable String app, @PathVariable String id, HttpServletRequest request) {
        return submissions.projectDetail(app, id, projectUser(request));
    }

    @PostMapping("/application/{app}")
    @WrapUpResponseBody
    @Operation(summary = "确认提交或补交本轮项目知识")
    public JSONObject submit(
            @PathVariable String app, @RequestBody JSONObject input, HttpServletRequest request) {
        return submissions.submit(app, input, projectUser(request));
    }

    @GetMapping("/review")
    @WrapUpResponseBody
    @Operation(summary = "分页查询项目投稿审核队列")
    public JSONObject queue(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize,
            HttpServletRequest request) {
        return submissions.queue(status, from, to, page, pageSize, access.resolve(request));
    }

    @GetMapping("/review/{id}")
    @WrapUpResponseBody
    @Operation(summary = "查看待审核投稿材料及审核结果")
    public JSONObject reviewDetail(@PathVariable String id, HttpServletRequest request) {
        return submissions.reviewDetail(id, access.resolve(request));
    }

    @PostMapping("/review/{id}")
    @WrapUpResponseBody
    @Operation(summary = "保存投稿逐项决定和最新审核意见")
    public JSONObject review(
            @PathVariable String id, @RequestBody JSONObject input, HttpServletRequest request) {
        return submissions.review(id, input, access.resolve(request));
    }

    @PostMapping("/review/{id}/publish")
    @WrapUpResponseBody
    @Operation(summary = "按已核准快照批量发行采纳项")
    public JSONObject publish(
            @PathVariable String id, @RequestBody JSONObject input, HttpServletRequest request) {
        return submissions.publish(id, input, access.resolve(request));
    }

    private UserInfo projectUser(HttpServletRequest request) {
        SpecialtyActor actor = access.resolve(request);
        if (!"web".equals(actor.channel())) {
            throw SpecialtyContent.error(ResponseData.ERROR_FORBIDDEN, "forbidden");
        }
        return SessionDataUtils.assertGetSessionUser(request);
    }
}
