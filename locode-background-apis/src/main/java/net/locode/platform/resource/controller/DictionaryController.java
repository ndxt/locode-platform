package net.locode.platform.resource.controller;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.JavaBeanMetaData;
import com.centit.support.common.ObjectException;
import com.centit.support.common.ParamName;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.parameters.RequestBody;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.common.JsonResultUtils;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseMapData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpContentType;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import org.apache.commons.lang3.StringEscapeUtils;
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
@RequestMapping("/dict")
public class DictionaryController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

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
    public PageQueryResult<DataCatalog> list(String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> searchColumn = BaseController.collectRequestParameters(request);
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
    public DataCatalog getCatalog(@PathVariable String catalogCode) {
        return dictionaryManager.getCatalogIncludeDataPiece(catalogCode);
    }

    /**
     * catalogCode是否不存在
     *
     * @param catalogCode catalogCode
     * @return result
     */
    @Operation(summary = "根据数据字典类别代码查询字典是否不存在", description = "根据数据字典类别代码查询字典是否不存在。")
    @Parameter(
            name = "catalogCode",  required = true
    )
    @RequestMapping(value = "/notexists/{catalogCode}", method = {RequestMethod.GET})
    @WrapUpResponseBody(contentType = WrapUpContentType.RAW)
    public boolean isNotExistsCatalogCode(@PathVariable String catalogCode) {
        DataCatalog dbDataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        return null == dbDataCatalog;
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
    @RecordOperationLog(content = "操作IP地址:{loginIp},用户{loginUser.userName}新增字典类别",
            tag = "{loginUser.userCode}")
    @WrapUpResponseBody
    public void createCatalog(@Valid DataCatalog dataCatalog, HttpServletRequest request, HttpServletResponse response) {

        dictionaryManager.saveNewObject(dataCatalog);
       /* if (dataCatalog.getDataDictionaries() != null && dataCatalog.getDataDictionaries().size() > 0) {
            for (DataDictionary d : dataCatalog.getDataDictionaries()) {
                d.setDataValue(StringEscapeUtils.unescapeHtml4(d.getDataValue()));
                d.setDataDesc(StringEscapeUtils.unescapeHtml4(d.getDataDesc()));
                d.setCatalogCode(dataCatalog.getCatalogCode());
            }
            dictionaryManager.saveCatalogIncludeDataPiece(dataCatalog);
        }*/
        //JsonResultUtils.writeSingleDataJson(dataCatalog.getCatalogCode(), response);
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
    @RecordOperationLog(content = "操作IP地址:{loginIp},用户{loginUser.userName}更新字典类别",
            tag = "{catalogCode}")
    @WrapUpResponseBody
    public ResponseData updateCatalog(
            @Parameter(description = "数据字典的类别代码", required = true) @ParamName("catalogCode") @PathVariable String catalogCode,
            @Valid DataCatalog dataCatalog, HttpServletRequest request) {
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
    @RequestMapping(value = "/editDictionary/{catalogCode}", method = {RequestMethod.GET})
    @WrapUpResponseBody
    public ResponseData getDataDictionaryDetail(
            @Parameter(description = "数据字典的类别代码", required = true) @PathVariable String catalogCode,
            HttpServletRequest request) {
        Map<String, Object> searchColumn = BaseController.collectRequestParameters(request);
        searchColumn.put("catalogCode", catalogCode);
        List<DataDictionary> datas = dictionaryManager.listDataDictionarys(searchColumn);
        DataCatalog catalog = dictionaryManager.getDataCatalog(catalogCode);
        if (catalog !=null && "T".equals(catalog.getCatalogType())) {
            CollectionsOpt.sortAsTree(datas,
                    (p, c) -> StringUtils.equals(p.getDataCode(), c.getExtraCode()));
        }
        ResponseMapData resData = new ResponseMapData();
        resData.addResponseData("dataDictionary", datas);
        //resData.addResponseData("langs", CodeRepositoryUtil.getLabelValueMap("SUPPORT_LANG"));
        return resData;
    }

    @Operation(
        summary = "更新某个字典目录里的字典明细",
        description = "更新某个字典目录里的字典明细",
        requestBody = @RequestBody(
            description = "字典明细的对象信息",
            required = true,
            content = @Content(schema = @Schema(implementation = DataDictionary.class))
        )
    )
    @RequestMapping(value = "/dictionaryPiece/{catalogCode}/{dataCode}", method = {RequestMethod.PUT})
    @RecordOperationLog(content = "操作IP地址:{loginIp},用户{loginUser.userName}更新数据字典",
            tag = "{catalogCode}:{dataCode}")
    @WrapUpResponseBody
    public DataDictionary editDictionary(
            @Parameter(description = "数据字典的类别代码", required = true) @ParamName("catalogCode") @PathVariable String catalogCode,
            @Parameter(description = "数据字典的明细代码", required = true) @PathVariable String dataCode,
            @Valid DataDictionary dataDictionary,
            HttpServletRequest request) {

        DataDictionary dbDataDictionary = dictionaryManager.getDataDictionaryPiece(catalogCode,  dataCode);
        DataCatalog dbDataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        dataDictionary.setDataCode(dataCode);
        dataDictionary.setCatalogCode(catalogCode);
        dataDictionary.setDataValue(StringEscapeUtils.unescapeHtml4(dataDictionary.getDataValue()));
        dataDictionary.setDataDesc(StringEscapeUtils.unescapeHtml4(dataDictionary.getDataDesc()));
        BeanUtils.copyProperties(dataDictionary, dbDataDictionary, "id", "dataStyle");
        dictionaryManager.saveDataDictionaryPiece(dbDataDictionary);
        return dbDataDictionary;
    }

    /**
     * 删除字典目录
     *
     * @param catalogCode DataCatalog主键
     * @param request     {@link HttpServletRequest}
     * @return result
     */
    @Operation(summary = "根据数据字典目录代码删除字典目录", description = "根据数据字典目录代码删除字典目录。")
    @RequestMapping(value = "/{catalogCode}", method = RequestMethod.DELETE)
    @RecordOperationLog(content = "操作IP地址:{loginIp},用户{loginUser.userName}删除字典目录",
            tag = "{catalogCode}")
    @WrapUpResponseBody
    public ResponseData deleteCatalog(
            @Parameter(description = "数据字典目录代码", required = true) @ParamName("catalogCode") @PathVariable String catalogCode,
            HttpServletRequest request) {
        DataCatalog dataCatalog = dictionaryManager.getDataCatalog(catalogCode);
        dictionaryManager.deleteDataDictionary(catalogCode);
        return ResponseData.successResponse;

    }

    @Operation(summary = "导入excel到数据字典明细")
    @CrossOrigin(origins = "*", allowCredentials = "true", maxAge = 86400, methods = RequestMethod.POST)
    @RequestMapping(value = "/excelData/{catalogCode}", method = {RequestMethod.POST})
    @WrapUpResponseBody
    public DataCatalog importDataFromExcel(@PathVariable String catalogCode,
                                           HttpServletRequest request, HttpServletResponse response)
            throws IOException {
        try {
            InputStream fileInfo = UploadDownloadUtils.fetchInputStreamFromMultipartResolver(request).getRight();
            List<Map<String, Object>> excelList = ExcelImportUtil.loadMapFromExcelSheet(fileInfo, 0);
            List<DataDictionary> object = new ArrayList<>();
            JavaBeanMetaData javaBeanMetaData = JavaBeanMetaData.createBeanMetaDataFromType(DataDictionary.class);
            for (Map<String, Object> map : excelList) {
                DataDictionary dataDictionary = (DataDictionary) javaBeanMetaData.createBeanObjectFromMap(map);
                dataDictionary.setCatalogCode(catalogCode);
                dataDictionary.setDataStyle("U");
                dataDictionary.setDataTag("T");
                dataDictionary.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                object.add(dataDictionary);
            }
            DataCatalog dataCatalog = dictionaryManager.getDataCatalog(catalogCode);
            if (dataCatalog == null) {
                return null;
            }
            //dataCatalog.getDataDictionaries().addAll(object);
            //dictionaryManager.saveCatalogIncludeDataPiece(dataCatalog);
            return dataCatalog;
        } catch (ObjectException | IllegalAccessException | InstantiationException e) {
            JsonResultUtils.writeMessageJson(e.getMessage(), response);
        }
        return null;
    }
    @Operation(summary = "导出数据字典明细", description = "导出数据字典明细")
    @Parameter(name = "catalogCode", description= "字典代码")
    @GetMapping("/export/{catalogCode}")
    public void exportDictionary(@PathVariable String catalogCode, HttpServletRequest request, HttpServletResponse response)
            throws IOException{
        Map<String, Object> searchColumn = new HashMap<>();
        searchColumn.put("catalogCode", catalogCode);
        //List<DataDictionary> data = dataDictionaryManager.listDataDictionarys(searchColumn);
        //InputStream inputStream = ExcelExportUtil.generateExcelStream(data, DataDictionary.class);
        //UploadDownloadUtils.downloadFile(inputStream, catalogCode+"数据字典明细.xlsx", request, response);
    }

    // 同步接口
}
