package net.locode.platform.specialty.service;

import com.alibaba.fastjson2.JSONObject;

import java.util.Map;
import java.util.Set;

/** Watermarks are read together on the primary. Tag keys resolve in the immutable Git tree at seq. */
public interface SpecialtySearchCatalog {
    record View(String physical, String indexUuid, long appliedSeq, Long applyingSeq, long semanticSeq, long confirmedSeq) { }

    View view();
    Map<String, JSONObject> tags(long seq, Set<String> keys);
}
