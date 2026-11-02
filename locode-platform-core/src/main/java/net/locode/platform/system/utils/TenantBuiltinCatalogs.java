package net.locode.platform.system.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

/** Canonical tenant dictionary identities and defaults, shared by tenant initialization and module import. */
public final class TenantBuiltinCatalogs {
    private TenantBuiltinCatalogs() { }

    public record Definition(String suffix, String name, String description, List<String> defaults) {
        public DataCatalog create(String tenant, String user) {
            DataCatalog catalog = new DataCatalog();
            catalog.setCatalogCode(tenant + suffix); catalog.setTopUnit(tenant); catalog.setCatalogName(name);
            catalog.setCatalogDesc(description); catalog.setCatalogType("L"); catalog.setCatalogStyle("F");
            catalog.setCreator(user); catalog.setCreateTime(new Date());
            catalog.setFieldDesc(JSONObject.parseObject("""
                    {"dataCode":{"isUse":"T","value":"编码"},
                    "dataOrder":{"isUse":"T","value":"排序"},
                    "dataValue":{"isUse":"T","value":"%s"},
                    "dataTag":{"isUse":"T","value":"启用"},
                    "dataDesc":{"isUse":"T","value":"描述"},
                    "extraCode":{"isUse":"F","value":"扩展编码"}}""".formatted(name)));
            List<DataDictionary> entries = new ArrayList<>();
            for (int i = 0; i < defaults.size(); i += 2) {
                DataDictionary entry = new DataDictionary(); entry.setCatalogCode(catalog.getCatalogCode());
                entry.setDataCode(defaults.get(i)); entry.setDataValue(defaults.get(i + 1));
                entry.setDataStyle("S"); entry.setDataStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE); entry.setDataOrder(1);
                entries.add(entry);
            }
            catalog.setDataDictionaries(entries); return catalog;
        }
    }

    public static final List<Definition> DEFINITIONS = List.of(
            new Definition(ConstValueRepo.DATA_CATALOG_UNIT_TYPE_SUFFIX, "机构类别", "平台内置的字典，用于创建子机构时指定", List.of("A", "一般机构")),
            new Definition(ConstValueRepo.DATA_CATALOG_RANK_SUFFIX, "行政职务", "平台内置的字典，用于关联用户和单位时指定", List.of("YG", "普通员工")),
            new Definition(ConstValueRepo.DATA_CATALOG_STATION_SUFFIX, "用户岗位", "平台内置的字典，用于关联用户和单位时指定", List.of("PT", "日常岗位")),
            new Definition(ConstValueRepo.DATA_CATALOG_POSTRANK_SUFFIX, "职级", "平台内置的字典，用于关联用户和单位时指定", List.of("A0", "普通等级")),
            new Definition(ConstValueRepo.DATA_CATALOG_REL_TYPE_SUFFIX, "用户机构关系", "平台内置的字典，用于关联用户和单位时指定", List.of("T", "从属关系", "F", "工作关系")));

    public static Definition find(String tenant, String code) {
        if (tenant == null || tenant.isBlank() || "system".equals(tenant) || code == null) return null;
        return DEFINITIONS.stream().filter(value -> (tenant + value.suffix()).equals(code)).findFirst().orElse(null);
    }
}
