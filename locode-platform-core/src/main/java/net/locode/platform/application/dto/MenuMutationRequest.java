package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSONObject;
import lombok.Data;

import java.io.Serializable;
import java.util.List;

/** Presence-aware menu patches: an omitted property is never overwritten. */
@Data
public class MenuMutationRequest implements Serializable {
    private static final long serialVersionUID = 1L;

    private String expectedFingerprint;
    private List<JSONObject> creates;
    private List<JSONObject> updates;
    private List<String> deleteModuleIds;
}
