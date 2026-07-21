package net.locode.platform.foundation.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.core.dao.CodeBook;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseMapData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

import java.util.List;
import java.util.Map;

@Tag(name = "系统日志", description = "系统日志维护接口")
@Controller
@RequestMapping("/sys/log")
public class OptLogController extends BaseController {

    @Autowired
    private OperationLogWriter optLogManager;

    @Operation(summary = "查询系统日志列表", description = "查询系统日志列表。")
    @GetMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public ResponseMapData list(
            @Parameter(description = "租户代码") String topUnit,
            @Parameter(description = "指需要显示的属性名") String[] field,
            @Parameter(description = "分页对象") PageDesc pageDesc,
            @Parameter(description = "上一页返回的 search_after 游标，深分页时使用") String searchAfter,
            HttpServletRequest request) {
        Map<String, Object> searchColumn = BaseController.collectRequestParameters(request);
        if(StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    getI18nMessage("error.701.field_is_blank",  request,"topUnit"));
        }
        JSONArray jsonArray = optLogManager.listOptLogsAsJson(field, searchColumn, pageDesc);
        ResponseMapData resData = new ResponseMapData();
        resData.addResponseData(PageQueryResult.OBJECT_LIST_LABEL, jsonArray);
        resData.addResponseData(PageQueryResult.PAGE_INFO_LABEL, pageDesc);
        String nextSearchAfter = StringBaseOpt.castObjectToString(
                searchColumn.get("nextSearchAfter"), "");
        if (StringUtils.isNotBlank(nextSearchAfter)) {
            resData.addResponseData("nextSearchAfter", nextSearchAfter);
        }
        resData.addResponseData(CodeBook.SELF_ORDER_BY, searchColumn.get(CodeBook.SELF_ORDER_BY));
        return resData;
    }

    /*
     * 查询单条日志
     * @param logId logId
     */
    @Operation(summary = "查询单条日志", description = "根据日志id查询单条日志。")
    @RequestMapping(value = "/{logId}", method = {RequestMethod.GET})
    @WrapUpResponseBody
    public ResponseData getOptLogById(
            @Parameter(description = "日志id", required = true) @PathVariable String logId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        OperationLog operationLog = optLogManager.getOptLogById(logId);
        if (null == operationLog) {
            return ResponseData.makeErrorMessage("日志信息不存在");
        }
        SecurityMetadata.assertAnyTeamMember(operationLog.getTopUnit(), currentUser.getUserCode());
        return ResponseData.makeResponseData(DictionaryMapUtils.objectToJSON(
                operationLog.getTopUnit(), operationLog));
    }

    /*
     * 删除某时段之前的系统日志
     * @param beginDate Date
     */
    @Operation(summary = "删除某时段之前的系统日志", description = "删除某时段之前的系统日志。")
    @RequestMapping(value = "/delete/{beginDate}", method = {RequestMethod.DELETE})
    @RecordOperationLog(content = "操作IP地址:{loginIp},用户{loginUser.userName}删除日志", module = "optLog", method = "delete", topUnit = "topUnit")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public ResponseData deleteByTime(
            @Parameter(description = "租户代码") String topUnit,
            @Parameter(description = "删除时间范围", required = true) @PathVariable String beginDate) {
        if(StringBaseOpt.isNvl(beginDate)){
            return ResponseData.makeErrorMessage("请指定具体的删除时间范围！");
        }
        int delete = optLogManager.deleteByTime(topUnit, beginDate);
        return ResponseData.makeSuccessResponse(StringBaseOpt.castObjectToString(delete));
    }

    @Operation(summary = "按应用查询日志", description = "按应用查询日志。")
    @GetMapping("/query/{moduleId}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public List<OperationLog> queryOptLog(
            @Parameter(description = "租户代码") String topUnit,
            @Parameter(description = "业务系统名", required = true) @PathVariable String moduleId,
            @Parameter(description = "分页查询起始页面") Integer startPos,
            @Parameter(description = "每页大小") Integer maxSize,
            HttpServletRequest request) {
        Map<String, Object> searchColumn = BaseController.collectRequestParameters(request);
        searchColumn.remove("startPos");
        searchColumn.remove("maxSize");
        searchColumn.put("moduleId", moduleId);
        return optLogManager.listOptLog(topUnit, searchColumn, startPos, maxSize);
    }

    @Operation(summary = "按应用查询日志条数", description = "按应用查询日志条数。")
    @GetMapping("/count/{moduleId}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public Integer countOptLog(
            @Parameter(description = "租户代码") String topUnit,
            @Parameter(description = "业务系统名", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        Map<String, Object> searchColumn = BaseController.collectRequestParameters(request);
        searchColumn.put("moduleId", moduleId);
        return optLogManager.countOptLog(topUnit, searchColumn);
    }

}
