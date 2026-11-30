package net.locode.platform.specialty.service;

import com.alibaba.fastjson2.JSONObject;

import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.system.po.UserInfo;

public interface SpecialtySubmissionManager {
    JSONObject application(String appId, int page, int pageSize, UserInfo user);

    JSONObject linked(String appId, UserInfo user);

    JSONObject submit(String appId, JSONObject input, UserInfo user);

    JSONObject projectDetail(String appId, String submissionId, UserInfo user);

    JSONObject queue(
            String status, String from, String to, int page, int size, SpecialtyActor actor);

    JSONObject reviewDetail(String id, SpecialtyActor actor);

    JSONObject review(String id, JSONObject input, SpecialtyActor actor);

    JSONObject publish(String id, JSONObject input, SpecialtyActor actor);
}
