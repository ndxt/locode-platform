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
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.parameters.RequestBody;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.JsonResultUtils;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpContentType;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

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
     * @param topUnit    指需要的属性名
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
        //searchColumn.put("topUnit", topUnit);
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
        return dictionaryManager.getCatalogIncludeDataPiece(catalogCode);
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
    @CertificateFilter(topUnit = "topUnit")
    public boolean isExistsCatalogCode(@PathVariable String catalogCode, String topUnit) {
        DataCatalog dbDataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        return dbDataCatalog != null;
    }

    @Operation(
        summary = "新增字典类别",
        description = "新增字典类别",
        requestBody = @RequestBody(
            description = "新增字典类别,输入框有提示的都是必填项",
            required = true,
            content = @Content(schema = @Schema(implementation = DataCatalog.class))
        )
    )
    @RequestMapping(method = {RequestMethod.POST})
    @RecordOperationLog(content = "操作IP地址:{loginIp},用户{loginUser.userName}新增字典类别", module = "dictionary",
            tag = "{loginUser.userCode}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER, topUnit = "dataCatalog.topUnit")
    public void createCatalog(DataCatalog dataCatalog) {
        dictionaryManager.saveDataCatalog(dataCatalog);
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
        description = "更新字典类别信息",
        requestBody = @RequestBody(
            description = "更新字典类别新的对象信息",
            required = true,
            content = @Content(schema = @Schema(implementation = DataCatalog.class))
        )
    )
    @RequestMapping(value = "/{catalogCode}", method = {RequestMethod.PUT})
    @RecordOperationLog(content = "操作IP地址:{loginIp},用户{loginUser.userName}更新字典类别", module = "dictionary",
            tag = "{catalogCode}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER, topUnit = "dataCatalog.topUnit")
    public ResponseData updateCatalog(
            @Parameter(description = "数据字典的类别代码", required = true) @ParamName("catalogCode") @PathVariable String catalogCode,
            DataCatalog dataCatalog, HttpServletRequest request) {
        DataCatalog dbDataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        if (null == dbDataCatalog) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request,
                            "DataCatalog", catalogCode));
        }

        DataCatalog oldValue = new DataCatalog();
        BeanUtils.copyProperties(dbDataCatalog, oldValue);
        BeanUtils.copyProperties(dataCatalog, dbDataCatalog, "catalogStyle", "catalogCode", "dataDictionaries");
        dictionaryManager.updateDataCatalog(dbDataCatalog);
        return ResponseData.successResponse;
    }

    @Operation(summary = "获取字典的详细信息", description = "根据字典类别代码获取字典的详细信息")
    @RequestMapping(value = "/dictionary/{catalogCode}", method = {RequestMethod.GET})
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public List<DataDictionary>  getDataDictionaryDetail(
            @Parameter(description = "数据字典的类别代码", required = true) @PathVariable String catalogCode,
            String topUnit, HttpServletRequest request) {
        Map<String, Object> searchColumn = BaseController.collectRequestParameters(request);
        searchColumn.put("catalogCode", catalogCode);
        List<DataDictionary> datas = dictionaryManager.listDataDictionaries(searchColumn);
        DataCatalog catalog = dictionaryManager.getDataCatalog(catalogCode);
        if (catalog !=null && "T".equals(catalog.getCatalogType())) {
            CollectionsOpt.sortAsTree(datas,
                    (p, c) -> StringUtils.equals(p.getDataCode(), c.getExtraCode()));
        }
        return datas;
    }

    /**
     * 删除字典目录
     *
     * @param catalogCode DataCatalog主键
     * @param topUnit     {@link HttpServletRequest}
     * @return result
     */
    @Operation(summary = "根据数据字典目录代码删除字典目录", description = "根据数据字典目录代码删除字典目录。")
    @RequestMapping(value = "/{catalogCode}", method = RequestMethod.DELETE)
    @RecordOperationLog(content = "操作IP地址:{loginIp},用户{loginUser.userName}删除字典目录", module = "dictionary",
            tag = "{catalogCode}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    public ResponseData deleteCatalog(
            @Parameter(description = "数据字典目录代码", required = true)
             @PathVariable String catalogCode, String topUnit) {
        //DataCatalog dataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        dictionaryManager.deleteDataDictionary(catalogCode);
        return ResponseData.successResponse;

    }

    // TODO 这个接口需要重新设计
    @Operation(summary = "导入excel到数据字典明细")
    @RequestMapping(value = "/excelData/{catalogCode}", method = {RequestMethod.POST})
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public DataCatalog importDataFromExcel(@PathVariable String catalogCode, String topUnit,
                                           HttpServletRequest request, HttpServletResponse response)
            throws IOException {
        try {
            InputStream fileInfo = UploadDownloadUtils.fetchInputStreamFromRequest(request).getRight();
            List<Map<String, Object>> excelList = ExcelImportUtil.loadMapFromExcelSheet(fileInfo, 0);
            List<DataDictionary> object = new ArrayList<>();
            JavaBeanMetaData javaBeanMetaData = JavaBeanMetaData.createBeanMetaDataFromType(DataDictionary.class);
            for (Map<String, Object> map : excelList) {
                DataDictionary dataDictionary = (DataDictionary) javaBeanMetaData.createBeanObjectFromMap(map);
                dataDictionary.setCatalogCode(catalogCode);
                dataDictionary.setDataStyle("U");
                dataDictionary.setDataStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
                dataDictionary.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                object.add(dataDictionary);
            }
            DataCatalog dataCatalog = dictionaryManager.getDataCatalog(catalogCode);
            if (dataCatalog == null) {
                return null;
            }
            // dataCatalog.getDataDictionaries().addAll(object);
            dictionaryManager.saveDataDictionaryPiece(catalogCode, object);
            return dataCatalog;
        } catch (ObjectException | IllegalAccessException | InstantiationException e) {
            JsonResultUtils.writeMessageJson(e.getMessage(), response);
        }
        return null;
    }

    @Operation(summary = "导出数据字典明细", description = "导出数据字典明细")
    @Parameter(name = "catalogCode", description= "字典代码")
    @GetMapping("/export/{catalogCode}")
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public void exportDictionary(@PathVariable String catalogCode, String topUnit,
                                 HttpServletRequest request, HttpServletResponse response)
            throws IOException{
        Map<String, Object> searchColumn = new HashMap<>();
        searchColumn.put("catalogCode", catalogCode);
        List<DataDictionary> data = dictionaryManager.listDataDictionaries(searchColumn);
        InputStream inputStream = ExcelExportUtil.generateExcelStream(data, DataDictionary.class);
        UploadDownloadUtils.downloadFile(inputStream, catalogCode+"数据字典明细.xlsx", request, response);
    }
    // 同步接口
}
