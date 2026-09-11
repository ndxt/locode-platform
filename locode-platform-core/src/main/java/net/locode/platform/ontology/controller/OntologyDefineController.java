package net.locode.platform.ontology.controller;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.binding.OntologyDriftDetector;
import net.locode.platform.ontology.service.OntologyContextService;
import net.locode.platform.ontology.service.OntologyScopePage;
import net.locode.platform.ontology.service.OntologyImpactService;
import net.locode.platform.ontology.service.OntologyManager;
import net.locode.platform.ontology.reverse.ReverseModelingManager;
import net.locode.platform.ontology.service.OntologyValidationService;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.List;

/**
 * 本体定义接口（M1：草稿读写 + 发布 + 版本查询）。
 * 语义校验、上下文检索与 MCP 工具在 M2/M3 接入；运行时对象查询与动作在 M5。
 */
@Tag(name = "业务本体定义接口", description = "本体草稿读写、发布与版本查询")
@Controller
@RequestMapping("/app/ontology")
public class OntologyDefineController extends BaseController {

    @Autowired
    private OntologyManager ontologyManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private ModuleManager moduleManager;

    @Autowired
    private OntologyValidationService ontologyValidationService;

    @Autowired
    private OntologyDriftDetector ontologyDriftDetector;

    @Autowired
    private OntologyContextService ontologyContextService;

    @Autowired
    private OntologyImpactService ontologyImpactService;

    @Autowired
    private ReverseModelingManager reverseModelingManager;
    @Autowired
    private net.locode.platform.ontology.service.OntologyAccess access;
    @Autowired
    private net.locode.platform.ontology.service.OntologyActionPreviewService actionPreview;
    @Autowired
    private net.locode.platform.ontology.service.OntologyCandidateManager candidates;

    @Operation(summary = "分页读取独立本体候选清单", description = "开发者范围；仅返回修订和评审状态，不返回内容及历史")
    @GetMapping("/candidates/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject listCandidates(@PathVariable String applicationId, @PathVariable String moduleId,
                                     @RequestParam(required = false) Integer offset,
                                     @RequestParam(required = false) Integer limit) {
        return candidates.list(applicationId, moduleId, offset, limit);
    }

    @Operation(summary = "读取独立本体候选", description = "开发者范围，候选不参与本体草稿合并或发布")
    @GetMapping("/candidates/{applicationId}/{moduleId}/{candidateId}")
    @WrapUpResponseBody
    public JSONObject getCandidate(@PathVariable String applicationId, @PathVariable String moduleId,
                                    @PathVariable String candidateId) {
        return candidates.get(applicationId, moduleId, candidateId);
    }

    @Operation(summary = "保存独立本体候选", description = "来源与内容变更后重新待审；历史内容及确认保留")
    @PutMapping("/candidates/{applicationId}/{moduleId}/{candidateId}")
    @WrapUpResponseBody
    public JSONObject saveCandidate(@PathVariable String applicationId, @PathVariable String moduleId,
                                     @PathVariable String candidateId, @RequestBody JSONObject body) {
        if (body.getLong("baseVersion") == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "baseVersion 必填");
        return candidates.save(applicationId, moduleId, candidateId, body.getLongValue("baseVersion"),
                body.getString("category"), body.getJSONObject("content"), body.getJSONObject("evidence"));
    }

    @Operation(summary = "记录候选评审结果", description = "采纳/拒绝/延后与当前 hash 绑定，不自动导入或发布")
    @PostMapping("/candidates/{applicationId}/{moduleId}/{candidateId}/decision")
    @WrapUpResponseBody
    public JSONObject decideCandidate(@PathVariable String applicationId, @PathVariable String moduleId,
                                       @PathVariable String candidateId, @RequestBody JSONObject body) {
        if (body.getLong("baseVersion") == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "baseVersion 必填");
        return candidates.decide(applicationId, moduleId, candidateId, body.getLongValue("baseVersion"),
                body.getString("contentHash"), body.getString("decision"), body.getString("reason"));
    }

    @Operation(summary = "动作定义预检", description = "要求独立 preview 权限及当前发布版本；未检查实例权限和前置条件，固定不可执行")
    @PostMapping("/runtime/{ontologyId}/actions/{actionId}/preview")
    @WrapUpResponseBody
    public JSONObject previewAction(@PathVariable String ontologyId, @PathVariable String actionId,
                                    @RequestParam int expectedVersion,
                                    @RequestBody(required = false) JSONObject parameters, HttpServletRequest request) {
        SessionDataUtils.assertGetSessionUser(request);
        return actionPreview.preview(ontologyId, expectedVersion, actionId, parameters);
    }

    @Operation(summary = "暂存本体设计评审", description = "绑定当前草稿内容和全部分组修订，不确认推断业务事实")
    @PostMapping("/draft/stage/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject stageDraft(@PathVariable String applicationId, @PathVariable String moduleId,
                                 @RequestBody JSONObject body, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, user, true);
        JSONObject result = ontologyManager.stageDraft(applicationId, moduleId, body.getJSONObject("expectedRevisions"));
        logOperation(applicationId, "stage", "暂存本体设计评审：" + result.getString("reviewId"), user, request);
        return result;
    }

    @Operation(summary = "确认本体设计评审", description = "仅确认对应内容的设计评审；不授予业务动作执行权限，不改变 inferred 标记")
    @PostMapping("/draft/approve/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject approveDraft(@PathVariable String applicationId, @PathVariable String moduleId,
                                   @RequestBody JSONObject body, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, user, true);
        JSONObject result = ontologyManager.approveDraft(applicationId, moduleId, body.getString("reviewId"),
                body.getString("contentHash"), body.getString("comment"));
        logOperation(applicationId, "approve", "确认本体设计评审：" + result.getString("reviewId"), user, request);
        return result;
    }

    @Operation(summary = "读取已评审设计生成上下文", description = "仅开发者读取完整设计定义；不是普通用户定义发现或业务执行授权")
    @GetMapping("/draft/generation-context/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject generationContext(@PathVariable String applicationId, @PathVariable String moduleId,
                                        HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, user, true);
        return ontologyManager.getGenerationContext(applicationId, moduleId);
    }

    @Operation(summary = "发布前技术检查", description = "开发者查看阻断诊断、分组修订和 warning 确认信息；"
            + "不修改草稿、不代表业务批准，发布时仍重新校验")
    @PostMapping("/draft/publication-preview/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject previewPublication(@PathVariable String applicationId, @PathVariable String moduleId,
                                        HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, true);
        return ontologyManager.previewPublication(applicationId, moduleId);
    }

    @Operation(summary = "逆向建模向导预览", description = "表结构候选 + 生命周期骨架 + 编译检查 + "
            + "API/页面存量清单（全部 inferred 候选，不写草稿）")
    @PostMapping("/reverse/preview/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject reversePreview(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            @Parameter(description = "数据源ID（可选）") @RequestParam(required = false) String serviceId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, false);
        return reverseModelingManager.buildWizardPreview(applicationId, moduleId, serviceId);
    }

    @Operation(summary = "漂移检测", description = "核对草稿来源工件当前状态，产出 stale/broken 诊断"
            + "（提示级，ADR-9：不阻断、不修改本体）")
    @PostMapping("/draft/drift/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public List<OntologyDiagnostic> detectDrift(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, false);
        return ontologyDriftDetector.detect(applicationId, moduleId);
    }

    @Operation(summary = "语义上下文摘要", description = "已发布版本的紧凑对象/动作摘要，供 AI 意图检索；"
            + "不含 inferred 元素与 hide 属性")
    @GetMapping("/context/summary/{ontologyId}")
    @WrapUpResponseBody
    public JSONObject contextSummary(
            @Parameter(description = "本体ID", required = true) @PathVariable String ontologyId,
            @Parameter(description = "关键词过滤（对象/动作）") @RequestParam(required = false) String keyword,
            @Parameter(description = "最大记录数，服务端上限 200") @RequestParam(required = false) Integer limit,
            @Parameter(description = "过滤后对象及动作的起始位置，默认 0") @RequestParam(required = false) Integer offset,
            HttpServletRequest request) {
        OntologyDefine definition = checkPublishedReadable(ontologyId, request);
        return definition == null ? null : ontologyContextService.summary(ontologyId, keyword, limit, offset);
    }

    @Operation(summary = "发现模块本体", description = "列出当前应用模块范围内每个本体的最新已发布版本，"
            + "供 Preview Agent 和外部 MCP 在读取上下文前解析存储ID")
    @GetMapping("/context/scope/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject contextScope(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            @Parameter(description = "起始位置，默认0") @RequestParam(required = false) Integer offset,
            @Parameter(description = "每页数量，默认50，上限200") @RequestParam(required = false) Integer limit,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, false);
        return OntologyScopePage.build(applicationId, moduleId,
                ontologyManager.listLatestPublishedByScope(applicationId, moduleId), offset, limit);
    }

    @Operation(summary = "对象详情上下文", description = "属性（hide 除外）、关系、关联动作与生命周期")
    @GetMapping("/context/full/{ontologyId}/{objectId}")
    @WrapUpResponseBody
    public JSONObject contextFull(
            @Parameter(description = "本体ID", required = true) @PathVariable String ontologyId,
            @Parameter(description = "对象ID", required = true) @PathVariable String objectId,
            HttpServletRequest request) {
        OntologyDefine definition = checkPublishedReadable(ontologyId, request);
        return definition == null ? null : ontologyContextService.full(ontologyId, objectId);
    }

    @Operation(summary = "对象关系邻域", description = "对象一跳关联（关系、方向、基数、邻居摘要）")
    @GetMapping("/context/neighborhood/{ontologyId}/{objectId}")
    @WrapUpResponseBody
    public JSONObject contextNeighborhood(
            @Parameter(description = "本体ID", required = true) @PathVariable String ontologyId,
            @Parameter(description = "对象ID", required = true) @PathVariable String objectId,
            @Parameter(description = "邻域深度：1 或 2") @RequestParam(defaultValue = "1") int depth,
            @Parameter(description = "最大邻居数，服务端上限 200") @RequestParam(required = false) Integer limit,
            HttpServletRequest request) {
        OntologyDefine definition = checkPublishedReadable(ontologyId, request);
        return definition == null ? null
                : ontologyContextService.neighborhood(ontologyId, objectId, depth, limit);
    }

    @Operation(summary = "来源影响分析", description = "来源工件（表/API/流程/页面/需求章节）变更影响的本体元素")
    @GetMapping("/impact/source")
    @WrapUpResponseBody
    public JSONArray impactOfSource(
            @RequestParam String ontologyId,
            @Parameter(description = "来源类型", required = true) @RequestParam String toType,
            @Parameter(description = "来源ID", required = true) @RequestParam String toId,
            HttpServletRequest request) {
        SessionDataUtils.assertGetSessionUser(request);
        return ontologyImpactService.impactOfSource(ontologyId, toType, toId);
    }

    @Operation(summary = "元素依赖分析", description = "本体元素依赖的全部资源（动作写哪些资源）")
    @GetMapping("/impact/element")
    @WrapUpResponseBody
    public JSONArray dependenciesOfElement(
            @Parameter(description = "本体存储ID") @RequestParam String ontologyId,
            @Parameter(description = "元素类型", required = true) @RequestParam String fromType,
            @Parameter(description = "元素ID", required = true) @RequestParam String fromId,
            HttpServletRequest request) {
        SessionDataUtils.assertGetSessionUser(request);
        return ontologyImpactService.dependenciesOfElement(ontologyId, fromType, fromId);
    }

    @Operation(summary = "来源变更影响分析", description = "聚合受影响本体元素、下游实现/投影、诊断和建议发布顺序")
    @GetMapping("/impact/analyze/source")
    @WrapUpResponseBody
    public JSONObject analyzeSourceImpact(
            @RequestParam String ontologyId,
            @Parameter(description = "来源类型", required = true) @RequestParam String toType,
            @Parameter(description = "来源ID", required = true) @RequestParam String toId,
            HttpServletRequest request) {
        SessionDataUtils.assertGetSessionUser(request);
        return ontologyImpactService.analyzeSource(ontologyId, toType, toId);
    }

    @Operation(summary = "本体元素变更影响分析", description = "聚合同版本依赖、反向引用和建议发布顺序")
    @GetMapping("/impact/analyze/element")
    @WrapUpResponseBody
    public JSONObject analyzeElementImpact(
            @Parameter(description = "本体存储ID") @RequestParam String ontologyId,
            @Parameter(description = "元素类型", required = true) @RequestParam String fromType,
            @Parameter(description = "元素ID", required = true) @RequestParam String fromId,
            HttpServletRequest request) {
        SessionDataUtils.assertGetSessionUser(request);
        return ontologyImpactService.analyzeElement(ontologyId, fromType, fromId);
    }

    /**
     * 已发布本体的可读性检查：存在且有应用读权限；返回非 null 表示可读
     */
    private OntologyDefine checkPublishedReadable(String ontologyId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        OntologyDefine define = ontologyManager.getLatestPublished(ontologyId);
        if (define == null) {
            return null;
        }
        checkApplicationPower(define.getApplicationId(), currentUser, false);
        return define;
    }

    @Operation(summary = "校验本体草稿", description = "对合并后的草稿运行结构/引用/语义图校验，"
            + "返回按 error→warning→info 排序的诊断列表（诊断格式见 m1/ontology-diagnostics-codes.md）")
    @PostMapping("/draft/validate/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public List<OntologyDiagnostic> validateDraft(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, false);
        JSONObject draft = ontologyManager.getMergedDraft(applicationId, moduleId);
        if (draft == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "未找到模块 " + moduleId + " 的本体草稿");
        }
        return ontologyValidationService.validate(draft);
    }

    @Operation(summary = "读取合并后的本体草稿", description = "默认文档与全部分组文档合并为一个逻辑定义，不存在返回 null")
    @GetMapping("/draft/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject getDraft(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, false);
        return ontologyManager.getMergedDraft(applicationId, moduleId);
    }

    @GetMapping("/draft/revisions/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject draftRevisions(@PathVariable String applicationId, @PathVariable String moduleId) {
        return ontologyManager.getDraftRevisions(applicationId, moduleId);
    }

    @Operation(summary = "保存本体草稿", description = "body: {groupId?, baseVersion, definition}；乐观并发冲突报 ONT-VER-301")
    @PutMapping("/draft/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public JSONObject saveDraft(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            @RequestBody JSONObject body,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, true);
        JSONObject definition = body.getJSONObject("definition");
        if (definition == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体定义（definition）不能为空");
        }
        ontologyManager.saveDraft(applicationId, moduleId, body.getString("groupId"),
                definition, body.getLongValue("baseVersion"), currentUser.getUserCode());
        logOperation(applicationId, "save", "保存本体草稿：" + definition.getString("ontologyId"),
                currentUser, request);
        // 返回最新草稿（含递增后的版本号），供前端更新 baseVersion
        return ontologyManager.getMergedDraft(applicationId, moduleId);
    }

    @Operation(summary = "发布本体", description = "合并草稿快照为新版本（不可变）并重建索引，同事务")
    @PostMapping("/publish/{applicationId}/{moduleId}")
    @WrapUpResponseBody
    public OntologyDefine publishOntology(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            @RequestBody(required = false) JSONObject review,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, true);
        OntologyDefine define = ontologyManager.publishOntology(
                applicationId, moduleId, currentUser.getUserCode(),
                review == null ? null : review.getString("confirmationToken"));
        logOperation(applicationId, "publish",
                "发布本体：" + define.getOntologyId() + " v" + define.getVersion(), currentUser, request);
        return define;
    }

    @Operation(summary = "读取最新已发布版本", description = "不存在返回 null；运行时使用已发布版本，草稿不参与运行时")
    @GetMapping("/published/{ontologyId}")
    @WrapUpResponseBody
    public OntologyDefine getLatestPublished(
            @Parameter(description = "本体ID", required = true) @PathVariable String ontologyId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        OntologyDefine define = ontologyManager.getLatestPublished(ontologyId);
        if (define != null) {
            checkApplicationPower(define.getApplicationId(), currentUser, false);
        }
        return define;
    }

    @Operation(summary = "本体发布版本列表", description = "新版本在前")
    @GetMapping("/versions/{ontologyId}")
    @WrapUpResponseBody
    public List<OntologyDefine> listVersions(
            @Parameter(description = "本体ID", required = true) @PathVariable String ontologyId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        List<OntologyDefine> versions = ontologyManager.listVersions(ontologyId);
        if (versions != null && !versions.isEmpty()) {
            checkApplicationPower(versions.get(0).getApplicationId(), currentUser, false);
        }
        return versions;
    }

    private void checkModulePower(String applicationId, String moduleId,
                                  UserInfo currentUser, boolean needWrite) {
        access.requireModule(applicationId, moduleId, needWrite);
    }

    @GetMapping("/published/{applicationId}/{moduleId}/{slug}")
    @WrapUpResponseBody
    public OntologyDefine publishedByScope(@PathVariable String applicationId,
                                           @PathVariable String moduleId, @PathVariable String slug) {
        ApplicationInfo app = access.requireModule(applicationId, moduleId);
        return ontologyManager.getLatestPublished(net.locode.platform.ontology.utils.OntologyIdentity
                .storageId(app.getTopUnit(), applicationId, moduleId, slug));
    }

    private void checkApplicationPower(String applicationId, UserInfo currentUser, boolean needWrite) {
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        if (needWrite) {
            SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(),
                    applicationId, currentUser.getUserCode());
        } else {
            SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(), currentUser.getUserCode());
        }
    }

    private void logOperation(String applicationId, String method, String content,
                              UserInfo currentUser, HttpServletRequest request) {
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        OperationLogCenter.log(OperationLog.create()
                .module("ontology").method(method)
                .user(currentUser.getUserCode())
                .topUnit(applicationInfo != null ? applicationInfo.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content(content + "（模块：" + applicationId + "）"));
    }
}
