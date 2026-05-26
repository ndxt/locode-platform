package net.locode.platform.resource.controller;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.JavaBeanMetaData;
import com.centit.support.common.ObjectException;
import com.centit.support.common.ParamName;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.report.ExcelExportUtil;
import com.centit.support.report.ExcelImportUtil;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.JsonResultUtils;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpContentType;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Tag(name = "数据字典管理接口", description = "数据字典维护接口，包括数据字典类别和明细的维护")
@Controller
@RequestMapping("/res/dict")
public class DictionaryController extends BaseController {

    @Autowired
    private DictionaryManager dictionaryManager;

    /**
     * 查询所有字典目录列表
     *
     * @param topUnit  只能查询某一个租户下的数据字典
     * @param pageDesc 分页信息
     * @param request  {@link HttpServletRequest}
     * @return PageQueryResult
     */
    @Operation(summary = "查询所有字典目录列表", description = "查询所有字典目录列表。")
    @RequestMapping(method = RequestMethod.GET)
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER, topUnit = "topUnit")
    public PageQueryResult<DataCatalog> list(String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> searchColumn = BaseController.collectRequestParameters(request);
        searchColumn.put("topUnit", topUnit);
        List<DataCatalog> listObjects = dictionaryManager.listDataCatalogs(searchColumn, pageDesc);

        return PageQueryResult.createResult(
                dictionaryManager.appendRelativeAppInfo(listObjects), pageDesc);
    }

    /**
     * 查询单个字典目录
     *
     * @param catalogCode DataCatalog主键
     * @return DataCatalog
     */
    @Operation(summary = "查询单个字典目录", description = "根据数据字典类别代码查询单个字典目录。")
    @RequestMapping(value = "/{catalogCode}", method = {RequestMethod.GET})
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public DataCatalog getCatalog(@PathVariable String catalogCode, String topUnit) {
        DataCatalog dataCatalog = dictionaryManager.getCatalogIncludeDataPiece(catalogCode);
        if(StringUtils.equals(dataCatalog.getTopUnit(), topUnit)){
            return dataCatalog;
        }
        return null;
    }

    /**
     * catalogCode是否不存在
     *
     * @param catalogCode catalogCode
     * @return result
     */
    @Operation(summary = "根据数据字典类别代码查询字典是否存在", description = "根据数据字典类别代码查询字典是否存在。")
    @Parameter(
            name = "catalogCode",  required = true
    )
    @RequestMapping(value = "/exists/{catalogCode}", method = {RequestMethod.GET})
    @WrapUpResponseBody(contentType = WrapUpContentType.RAW)
    @CertificateFilter
    public boolean isExistsCatalogCode(@PathVariable String catalogCode) {
        DataCatalog dbDataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        return dbDataCatalog != null;
    }

    @Operation(
        summary = "新增字典类别",
        description = "新增字典类别"
    )
    @RequestMapping(method = {RequestMethod.POST})
    @RecordOperationLog(content = "创建字典类别：{dataCatalog.catalogCode}", module = "dictionary", method = "create", topUnit = "dataCatalog.topUnit")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER, topUnit = "dataCatalog.topUnit")
    public void createCatalog(@RequestBody DataCatalog dataCatalog, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        dataCatalog.setCreator(currentUser.getUserCode());
        dataCatalog.setLastUpdator(currentUser.getUserCode());
        dictionaryManager.saveNewDataCatalog(dataCatalog);
    }

    /**
     * 更新字典类别
     *
     * @param catalogCode DataCatalog主键
     * @param dataCatalog {@link DataCatalog}
     * @return result
     */
    @Operation(
        summary = "更新字典类别",
        description = "更新字典类别信息"
    )
    @RequestMapping(value = "/{catalogCode}", method = {RequestMethod.PUT})
    @RecordOperationLog(content = "修改字典类别：{catalogCode}", module = "dictionary", method = "update", topUnit = "dataCatalog.topUnit")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER, topUnit = "dataCatalog.topUnit")
    public ResponseData updateCatalog(
            @Parameter(description = "数据字典的类别代码", required = true) @ParamName("catalogCode") @PathVariable String catalogCode,
            @RequestBody DataCatalog dataCatalog, HttpServletRequest request) {
        DataCatalog dbDataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        if (null == dbDataCatalog) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request,
                            "DataCatalog", catalogCode));
        }
        BeanUtils.copyProperties(dataCatalog, dbDataCatalog, "topUnit", "catalogStyle", "catalogCode");
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        dbDataCatalog.setLastUpdator(currentUser.getUserCode());
        dictionaryManager.updateDataCatalog(dbDataCatalog);
        return ResponseData.successResponse;
    }

    @Operation(summary = "删除字典类别", description = "删除指定字典类别及其所有数据项，catalogStyle 为 S 或 F 的系统字典不允许删除")
    @DeleteMapping("/{catalogCode}")
    @RecordOperationLog(content = "删除字典类别：{catalogCode}", module = "dictionary", method = "delete", topUnit = "topUnit")
    @WrapUpResponseBody
    public void deleteCatalog(
            @Parameter(description = "数据字典的类别代码", required = true) @PathVariable String catalogCode,
            HttpServletRequest request) {
        DataCatalog dbDataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        if (dbDataCatalog == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    getI18nMessage("error.604.object_not_found", request, "DataCatalog", catalogCode));
        }
        SecurityMetadata.assertResourceAdmin(dbDataCatalog.getTopUnit(), SessionDataUtils.assertGetSessionUserCode(request));
        if ("F".equals(dbDataCatalog.getCatalogStyle())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    getI18nMessage("error.403.permission_denied", request));
        }
        dictionaryManager.deleteDataDictionary(catalogCode);
    }

    @Operation(summary = "获取字典的详细信息", description = "根据字典类别代码获取字典的详细信息")
    @RequestMapping(value = "/details/{catalogCode}", method = {RequestMethod.GET})
    @WrapUpResponseBody
    public List<DataDictionary>  getDataDictionaryDetail(
            @Parameter(description = "数据字典的类别代码", required = true) @PathVariable String catalogCode, HttpServletRequest request) {
        DataCatalog catalog = dictionaryManager.getDataCatalog(catalogCode);
        if(catalog == null){
            return null;
        }
        //任何人都可以获取系统数据字典
        if( ! StringUtils.equals(catalog.getTopUnit(), ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)){
            UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
            SecurityMetadata.assertTenantUser(catalog.getTopUnit(), userInfo.getUserCode());
        }
        Map<String, Object> searchColumn = BaseController.collectRequestParameters(request);
        searchColumn.put("catalogCode", catalogCode);
        List<DataDictionary> dictionaries = dictionaryManager.listDataDictionaries(searchColumn);
        if ("T".equals(catalog.getCatalogType())) {
            CollectionsOpt.sortAsTree(dictionaries,
                    (p, c) -> StringUtils.equals(p.getDataCode(), c.getExtraCode()));
        }
        return dictionaries;
    }

    @Operation(summary = "导入excel到数据字典明细")
    @RequestMapping(value = "/fromExcel/{catalogCode}", method = {RequestMethod.POST})
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public DataCatalog importDataFromExcel(@PathVariable String catalogCode, String topUnit,
                                           HttpServletRequest request, HttpServletResponse response)
            throws Exception {
        try {
            InputStream fileInfo = UploadDownloadUtils.fetchInputStreamFromRequest(request).getRight();
            List<Map<String, Object>> excelList = ExcelImportUtil.loadMapFromExcelSheet(fileInfo, 0);
            List<DataDictionary> dictionaries = new ArrayList<>();
            JavaBeanMetaData javaBeanMetaData = JavaBeanMetaData.createBeanMetaDataFromType(DataDictionary.class);
            for (Map<String, Object> map : excelList) {
                DataDictionary dataDictionary = (DataDictionary) javaBeanMetaData.createBeanObjectFromMap(map);
                dataDictionary.setCatalogCode(catalogCode);
                dataDictionary.setDataStyle("U");
                dataDictionary.setDataStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
                dataDictionary.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                dictionaries.add(dataDictionary);
            }
            DataCatalog dataCatalog = dictionaryManager.getDataCatalog(catalogCode);
            if (dataCatalog == null || !StringUtils.equals(dataCatalog.getTopUnit(), topUnit)) {
                return null;
            }
            dictionaryManager.updateDataDictionaryPiece(dataCatalog, dictionaries);
            //dataCatalog.setDataDictionaries(dictionaries);
            return dataCatalog;
        } catch (ObjectException | IllegalAccessException | InstantiationException e) {
            JsonResultUtils.writeMessageJson(e.getMessage(), response);
        }
        return null;
    }

    @Operation(summary = "导出数据字典明细", description = "导出数据字典明细")
    @Parameter(name = "catalogCode", description= "字典代码")
    @GetMapping("/toExcel/{catalogCode}")
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public void exportDictionary(@PathVariable String catalogCode, String topUnit,
                                 HttpServletRequest request, HttpServletResponse response)
            throws IOException{
        DataCatalog dataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        if (dataCatalog == null || !StringUtils.equals(dataCatalog.getTopUnit(), topUnit)) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    this.getI18nMessage("error.403.permission_denied", request));
        }
        Map<String, Object> searchColumn = new HashMap<>();
        searchColumn.put("catalogCode", catalogCode);
        List<DataDictionary> data = dictionaryManager.listDataDictionaries(searchColumn);
        InputStream inputStream = ExcelExportUtil.generateExcelStream(data, DataDictionary.class);
        UploadDownloadUtils.downloadFile(inputStream, catalogCode+"数据字典明细.xlsx", request, response);
    }

}
