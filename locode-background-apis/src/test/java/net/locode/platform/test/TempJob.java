package net.locode.platform.test;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.security.SecurityOptUtils;

import java.util.Map;

public class TempJob {
    public static void main(String[] args) {
        //System.out.println(SecurityOptUtils.decodeSecurityString("cipher:py0HcYKZIkjd8AergvlE65oD4q27dMoqgOiXjj6M7Yw="));
        Map<String, Object> map = Map.of("a", 1, "bcd", "hello", "date", DatetimeOpt.currentUtilDate());
        System.out.println(JSON.toJSONString(map, JSONWriter.Feature.PrettyFormat));
    }
}
