package net.locode.platform.resource.service.impl;

import com.aliyun.alimt20181012.models.TranslateGeneralResponse;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.FieldType;
import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.resource.service.TranslateColumn;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Locale;

@Service
public class TranslateColumnImpl implements TranslateColumn {

    @Autowired
    private ApplicationProperties applicationProperties;

    private com.aliyun.teaopenapi.models.Config mtConfig = null;
    /**
     * 使用AK SK初始化账号Client
     * @return Client
     * @throws Exception 异常
     */

    private com.aliyun.alimt20181012.Client createClient() throws Exception {
        if(mtConfig == null) {
            mtConfig = new com.aliyun.teaopenapi.models.Config();
            mtConfig.setAccessKeyId(SecurityOptUtils.decodeSecurityString(
                    applicationProperties.getAliyunMtService().getAccessKey()));
            mtConfig.setAccessKeySecret(SecurityOptUtils.decodeSecurityString(
                    applicationProperties.getAliyunMtService().getAccessSecret()));
            mtConfig.setEndpoint(applicationProperties.getAliyunMtService().getEndpoint());
        }
        return new com.aliyun.alimt20181012.Client(mtConfig);
    }


    private String translate (String labelName) throws Exception {
        if(StringUtils.isBlank(labelName)){
            return null;
        }
        //避免翻译太长的字符串，这个费钱，哈哈
        if(labelName.length()>64){
            labelName = labelName.substring(0, 64);
        }
        com.aliyun.alimt20181012.Client client = this.createClient();
        com.aliyun.alimt20181012.models.TranslateGeneralRequest translateGeneralRequest
            = new com.aliyun.alimt20181012.models.TranslateGeneralRequest()
            .setFormatType("text")
            .setSourceLanguage("zh")
            .setTargetLanguage("en")
            .setSourceText(labelName)
            .setScene("general");
        com.aliyun.teautil.models.RuntimeOptions runtime = new com.aliyun.teautil.models.RuntimeOptions();

        TranslateGeneralResponse respond = client.translateGeneralWithOptions(translateGeneralRequest, runtime);
        String englishName =
            StringBaseOpt.castObjectToString(
                respond.getBody().getData().toMap().get("Translated"));
        //System.out.println(englishName);
        int nPos = englishName.indexOf(';');
        if(nPos>0){
            englishName = englishName.substring(0,nPos);
        }
        return englishName;

    }

    @Override
    public LeftRightPair<String, String> translateLabel(String labelName) {
        try {
            String english = translate(labelName);
            if(StringUtils.isBlank(english)){
                return LeftRightPair.of(labelName, labelName);
            }
            english = english.replaceAll(" ", "_");
            String columnName = english.toUpperCase(Locale.ROOT);
            return LeftRightPair.of(columnName, FieldType.mapPropName(columnName));
        } catch (Exception e){
            throw new ObjectException(ObjectException.SYSTEM_CONFIG_ERROR,
                "请确认开通了aliyun翻译接口服务，并且已正确配置：\r\n" +
                    "translate.service.aliyun.access.key 和 translate.service.aliyun.access.secret参数。");
        }
    }


}
