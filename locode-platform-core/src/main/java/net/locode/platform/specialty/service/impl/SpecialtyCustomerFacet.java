package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONObject;

import java.util.EnumMap;
import java.util.Map;

public enum SpecialtyCustomerFacet {
    ORGANIZATION_TYPE("customerType", "organizationType", Map.of(
            "government", "政府机关", "public-institution", "事业单位", "enterprise", "企业", "other", "其他")),
    OWNERSHIP("customerOwnership", "ownership", Map.of(
            "state-owned", "国有", "private", "民营", "other", "其他")),
    SIZE("customerSize", "size", Map.of("large", "大型企业", "sme", "中小企业"));

    private final String filterField;
    private final String entryField;
    private final Map<String, String> labels;

    SpecialtyCustomerFacet(String filterField, String entryField, Map<String, String> labels) {
        this.filterField = filterField;
        this.entryField = entryField;
        this.labels = labels;
    }

    public String filterField() {
        return filterField;
    }

    public String entryValue(JSONObject context) {
        return context.getString(entryField);
    }

    public String label(String value) {
        return labels.get(value);
    }

    private String validateCode(Object value, String field) {
        String code = SpecialtyContent.text(value, field);
        SpecialtyContent.check(labels.containsKey(code), field);
        return code;
    }

    static void validateContext(JSONObject context) {
        SpecialtyContent.fields(context, "organizationType", "ownership size");
        boolean enterprise = "enterprise".equals(ORGANIZATION_TYPE.validateCode(
                context.get("organizationType"), "customerContext.organizationType"));
        for (SpecialtyCustomerFacet facet : new SpecialtyCustomerFacet[]{OWNERSHIP, SIZE}) {
            if (context.containsKey(facet.entryField)) {
                String field = "customerContext." + facet.entryField;
                SpecialtyContent.check(enterprise, field);
                facet.validateCode(context.get(facet.entryField), field);
            }
        }
    }

    public static Map<SpecialtyCustomerFacet, String> readFilters(JSONObject input) {
        Map<SpecialtyCustomerFacet, String> filters = new EnumMap<>(SpecialtyCustomerFacet.class);
        for (SpecialtyCustomerFacet facet : values()) {
            if (input.containsKey(facet.filterField)) {
                filters.put(facet, facet.validateCode(input.get(facet.filterField), facet.filterField));
            }
        }
        return filters;
    }
}
