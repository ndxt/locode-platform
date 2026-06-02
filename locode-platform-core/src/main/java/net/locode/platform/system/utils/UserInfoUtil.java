package net.locode.platform.system.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.security.DesensitizeOptUtils;
import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;

import java.util.List;

public abstract class UserInfoUtil {

    public static JSONObject toJsonWithoutSensitive(UserInfo userInfo, int level){
        if(userInfo==null){
            return null;
        }
        JSONObject jsonObject = (JSONObject) JSON.toJSON(userInfo);
        jsonObject.remove("userPin");
        if(level>1) {
            //"idCardNo","regCellPhone", "regEmail",
            String idCardNo = jsonObject.getString("idCardNo");
            if(StringUtils.isNotBlank(idCardNo)){
                jsonObject.put("idCardNo", DesensitizeOptUtils.idCardNum(idCardNo));
            }
            String regCellPhone = jsonObject.getString("phoneNumber");
            if (StringUtils.isNotBlank(regCellPhone)) {
                jsonObject.put("phoneNumber", DesensitizeOptUtils.phone(
                        SecurityOptUtils.decodeSecurityString(regCellPhone)));
            }
            String regEmail = jsonObject.getString("emailId");
            if (StringUtils.isNotBlank(regEmail)) {
                jsonObject.put("emailId", DesensitizeOptUtils.email(regEmail));
            }
        }
        return jsonObject;
    }

    public static JSONObject toJsonWithoutSensitive(UserInfo userInfo){
        return toJsonWithoutSensitive(userInfo, 2);
    }

    public static JSONArray toJsonArrayWithoutSensitive(List<UserInfo> userInfoList){
        JSONArray jsonArray = new JSONArray();
        if(userInfoList==null||userInfoList.isEmpty())
            return jsonArray;
        for(UserInfo userInfo : userInfoList){
            jsonArray.add(UserInfoUtil.toJsonWithoutSensitive(userInfo, 2));
        }
        return jsonArray;
    }

    public static String extraTopUnitFromUserWord(String userWord){
        if(StringUtils.isBlank(userWord)) return null;
        int n = userWord.indexOf(":");
        if(n<1) return null;
        return userWord.substring(0, n);
    }
}
