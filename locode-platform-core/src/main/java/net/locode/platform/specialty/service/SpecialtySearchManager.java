package net.locode.platform.specialty.service;

import com.alibaba.fastjson2.JSONObject;

/** Complete public search results and exact counts at a checked catalog watermark. */
public interface SpecialtySearchManager {
    JSONObject search(JSONObject input);
    JSONObject facets();
}
