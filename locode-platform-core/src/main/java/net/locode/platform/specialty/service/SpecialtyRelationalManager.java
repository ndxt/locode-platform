package net.locode.platform.specialty.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.specialty.dto.SpecialtyActor;

/** Transactional catalog runtime behind the shared web and MCP authorization gate. */
public interface SpecialtyRelationalManager {
    JSONObject execute(String action, JSONObject input, SpecialtyActor actor);
    void recoverPending();
}
