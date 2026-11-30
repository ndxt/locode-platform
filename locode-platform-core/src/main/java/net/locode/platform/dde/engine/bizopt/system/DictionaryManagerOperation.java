package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * type: dictManager
 * optObject: "item(条目，默认) | catalog(目录)",
 * optType: "create | update | delete，必填",
 * catalogCode: "目录代码；仅 catalog/create 可省略并自动生成",
 * dataCode: "条目代码；item 操作必填，目录须为执行接口所属应用的同租户 W 关联",
 * data: "create/update 的属性对象；省略字段保持，显式 null 清空可空字段"
 */
@Service("dictionaryManagerOperation")
public class DictionaryManagerOperation implements BizOperation {
    private static final List<String> ITEM_FIELDS = List.of(
            "parentCode", "extraCode", "dataStatus", "dataValue", "dataStyle", "dataDesc", "dataOrder");
    private static final List<String> CATALOG_FIELDS = List.of(
            "catalogName", "catalogType", "catalogDesc", "fieldDesc", "needCache", "optType");

    @Autowired
    private DictionaryManager dictionaryManager;

    @Autowired
    private MessageSource messageSource;

    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode node, DataOptContext context) throws Exception {
        BizModelJSONTransform transform = new BizModelJSONTransform(bizModel);
        String object = OptNodeParamUtil.getStringParam(node, transform, "optObject", "item");
        String action = OptNodeParamUtil.getStringParam(node, transform, "optType", null);
        if (StringUtils.isBlank(action)) return missing("optType", context);
        if (!List.of("item", "catalog").contains(object)) return invalid("optObject", context);
        if (!List.of("create", "update", "delete").contains(action)) return invalid("optType", context);
        String applicationId = context.getOptApiInfo() == null ? null : context.getOptApiInfo().getApplicationId();
        if ("item".equals(object) && StringUtils.isBlank(applicationId)) return missing("applicationId", context);
        String topUnit = context.fetchTopUnit();
        if (StringUtils.isBlank(topUnit)) return missing("topUnit", context);
        String catalogCode = OptNodeParamUtil.getStringParam(node, transform, "catalogCode", null);
        String dataCode = OptNodeParamUtil.getStringParam(node, transform, "dataCode", null);
        if (StringUtils.isBlank(catalogCode) && !("catalog".equals(object) && "create".equals(action))) {
            return missing("catalogCode", context);
        }
        if ("item".equals(object) && StringUtils.isBlank(dataCode)) return missing("dataCode", context);
        JSONObject data = new JSONObject();
        if (!"delete".equals(action)) {
            Object value = OptNodeParamUtil.getParam(node, transform, "data");
            if (value == null) return missing("data", context);
            if (!(value instanceof Map<?, ?>)) return invalid("data", context);
            data = JSONObject.from(value);
        }
        Object result;
        if ("item".equals(object)) {
            DataDictionary dictionary = JSON.to(DataDictionary.class, data);
            dictionary.setCatalogCode(catalogCode);
            dictionary.setDataCode(dataCode);
            result = switch (action) {
                case "create" -> dictionaryManager.createDataDictionary(applicationId, topUnit, dictionary);
                case "update" -> dictionaryManager.updateDataDictionary(applicationId, topUnit, dictionary,
                        fields(data, ITEM_FIELDS));
                default -> dictionaryManager.deleteDataDictionary(applicationId, topUnit, catalogCode, dataCode);
            };
        } else {
            JSONObject metadata = new JSONObject(data);
            metadata.remove("dataDictionaries");
            DataCatalog catalog = JSON.to(DataCatalog.class, metadata);
            catalog.setCatalogCode(StringUtils.isBlank(catalogCode) ? null : catalogCode);
            catalog.setTopUnit(topUnit);
            catalog.setLastUpdator(context.getCurrentUserCode());
            catalog.setDataDictionaries(null);
            result = switch (action) {
                case "create" -> {
                    catalog.setCreator(context.getCurrentUserCode());
                    yield dictionaryManager.createDataCatalog(catalog);
                }
                case "update" -> dictionaryManager.updateDataCatalog(catalog, fields(data, CATALOG_FIELDS));
                default -> dictionaryManager.deleteDataCatalog(topUnit, catalogCode);
            };
        }
        bizModel.putDataSet(node.getId(), JSON.toJSON(result));
        return BizOptUtil.createResponseSuccessData(result instanceof Number number ? number.intValue() : 1);
    }

    private String[] fields(JSONObject data, List<String> fields) {
        return fields.stream().filter(data::containsKey).toArray(String[]::new);
    }

    private ResponseData missing(String field, DataOptContext context) {
        return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new Object[]{field}, context.getLocale()));
    }

    private ResponseData invalid(String field, DataOptContext context) {
        return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct", new Object[]{field}, context.getLocale()));
    }
}
