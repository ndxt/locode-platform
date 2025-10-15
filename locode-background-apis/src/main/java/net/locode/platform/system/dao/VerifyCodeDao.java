package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.system.po.VerifyCode;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

@Repository
public class VerifyCodeDao extends BaseDaoImpl<VerifyCode, String> {
    public void saveVerifyCode(VerifyCode verifyCode) {
        int len = StringUtils.length(verifyCode.getSendParams());
        if(len == 0){
            verifyCode.setSendParams("{}");
        } else if(len > 300){ // 避免数据库字段不够长
            verifyCode.setSendParams(StringUtils.substring(verifyCode.getSendParams(), 0, 300));
        }
        this.mergeObject(verifyCode);
    }

    public VerifyCode getVerifyCode(String verifyId) {
        return this.getObjectById(verifyId);
    }
}
