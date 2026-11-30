package net.locode.platform.specialty.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.specialty.dto.SpecialtyActor;

public interface SpecialtyManager {
    JSONObject execute(String action, JSONObject input, SpecialtyActor actor);
}
