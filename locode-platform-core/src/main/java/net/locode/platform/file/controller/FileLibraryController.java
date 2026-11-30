package net.locode.platform.file.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Controller
@RequestMapping("/file/library")
@Tag(name = "文件库管理", description = "个人、机构、项目与自建工作组文件库")
public class FileLibraryController extends BaseController {
    @Autowired
    private FileLibraryManager fileLibraryManager;

    @PostMapping
    @WrapUpResponseBody
    @Operation(summary = "创建自建工作组文件库")
    public JSONObject createLibrary(@RequestParam String applicationId, @RequestBody JSONObject values,
                                    HttpServletRequest request) {
        return fileLibraryManager.createLibrary(applicationId, commandName(values),
                SessionDataUtils.assertGetSessionUser(request));
    }

    @GetMapping
    @WrapUpResponseBody
    @Operation(summary = "只读查询当前应用上下文可访问的文件库")
    public List<FileLibraryInfo> listAccessibleLibraries(@RequestParam String applicationId,
            @RequestParam(required = false) String libraryType, HttpServletRequest request) {
        return fileLibraryManager.listAccessibleLibraries(applicationId,
                SessionDataUtils.assertGetSessionUser(request), libraryType);
    }

    @GetMapping("/{libraryId}")
    @WrapUpResponseBody
    @Operation(summary = "查看文件库详情")
    public JSONObject getLibrary(@RequestParam String applicationId, @PathVariable String libraryId,
                                 HttpServletRequest request) {
        return fileLibraryManager.getLibrary(applicationId, libraryId, SessionDataUtils.assertGetSessionUser(request));
    }

    @PutMapping("/{libraryId}")
    @WrapUpResponseBody
    @Operation(summary = "重命名自建工作组文件库")
    public JSONObject renameLibrary(@RequestParam String applicationId, @PathVariable String libraryId,
                                    @RequestBody JSONObject values, HttpServletRequest request) {
        return fileLibraryManager.renameLibrary(applicationId, libraryId, commandName(values),
                SessionDataUtils.assertGetSessionUser(request));
    }

    @DeleteMapping("/{libraryId}")
    @WrapUpResponseBody
    @Operation(summary = "删除自建工作组文件库")
    public void deleteLibrary(@RequestParam String applicationId, @PathVariable String libraryId,
                              HttpServletRequest request) {
        fileLibraryManager.deleteLibrary(applicationId, libraryId, SessionDataUtils.assertGetSessionUser(request));
    }

    @PostMapping("/personal/ensure")
    @WrapUpResponseBody
    @Operation(summary = "获取或首次初始化本人的个人文件库")
    public JSONObject ensurePersonalLibrary(@RequestParam String applicationId, HttpServletRequest request) {
        return fileLibraryManager.ensurePersonalLibrary(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @PostMapping("/organization/{unitCode}/ensure")
    @WrapUpResponseBody
    @Operation(summary = "获取或首次初始化本人任职机构的文件库")
    public JSONObject ensureOrganizationLibrary(@RequestParam String applicationId, @PathVariable String unitCode,
                                               HttpServletRequest request) {
        return fileLibraryManager.ensureOrganizationLibrary(applicationId, unitCode, SessionDataUtils.assertGetSessionUser(request));
    }

    @GetMapping("/{libraryId}/stat")
    @WrapUpResponseBody
    @Operation(summary = "统计当前可访问文件库的文件数量和总大小")
    public JSONObject calcLibraryFileSize(@RequestParam String applicationId, @PathVariable String libraryId,
                                         HttpServletRequest request) {
        fileLibraryManager.getLibrary(applicationId, libraryId, SessionDataUtils.assertGetSessionUser(request));
        return fileLibraryManager.calcLibraryFileSize(libraryId);
    }

    @GetMapping("/application/{applicationId}/stat")
    @WrapUpResponseBody
    @Operation(summary = "统计应用关联文件的数量和总大小")
    public JSONObject calcApplicationFileSize(@PathVariable String applicationId, HttpServletRequest request) {
        return fileLibraryManager.calcApplicationFileSize(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    private String commandName(JSONObject values) {
        if (values == null || values.keySet().stream().anyMatch(key -> !"libraryName".equals(key))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_library_command_invalid"));
        }
        return values.getString("libraryName");
    }
}
