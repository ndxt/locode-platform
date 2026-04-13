package net.locode.platform.resource.service.impl;

import com.aliyun.auth.credentials.Credential;
import com.aliyun.auth.credentials.provider.StaticCredentialProvider;
import com.aliyun.sdk.service.alimt20190107.AsyncClient;
import com.aliyun.sdk.service.alimt20190107.models.TranslateGeneralRequest;
import com.aliyun.sdk.service.alimt20190107.models.TranslateGeneralResponse;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.FieldType;
import com.centit.support.security.SecurityOptUtils;
import darabonba.core.client.ClientOverrideConfiguration;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.service.TranslateColumn;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Locale;

@Service
public class TranslateColumnImpl implements TranslateColumn {

    @Autowired
    private ApplicationProperties applicationProperties;

    private StaticCredentialProvider credentialProvider = null;
    /**
     * 使用AK SK初始化账号Client
     * @return Client
     */
    private AsyncClient createClient() {
        // Configure Credentials authentication information, including ak, secret, token
        if(credentialProvider==null) {
            credentialProvider = StaticCredentialProvider.create(Credential.builder()
                    .accessKeyId(SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getAliyunMtService().getAccessKey()))
                    .accessKeySecret(SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getAliyunMtService().getAccessSecret()))
                    //.securityToken("<your-token>") // use STS token
                    .build());
        }
        // Configure the Client
        return AsyncClient.builder()
                .region(applicationProperties.getAliyunMtService().getRegion()) // Region ID
                //.httpClient(httpClient) // Use the configured HttpClient, otherwise use the default HttpClient (Apache HttpClient)
                .credentialsProvider(credentialProvider)
                //.serviceConfiguration(Configuration.create()) // Service-level configuration
                // Client-level configuration rewrite, can set Endpoint, Http request parameters, etc.
                .overrideConfiguration(
                        ClientOverrideConfiguration.create()
                                .setEndpointOverride(applicationProperties.getAliyunMtService().getEndpoint())
                        //"mt.cn-hangzhou.aliyuncs.com"
                        //.setConnectTimeout(Duration.ofSeconds(30))
                )
                .build();
    }

    private String translate (String labelName) {
        if(StringUtils.isBlank(labelName)){
            return null;
        }
        //避免翻译太长的字符串，这个费钱，哈哈
        if(labelName.length()>64){
            labelName = labelName.substring(0, 64);
        }
        try(AsyncClient client = this.createClient()) {
            TranslateGeneralRequest translateGeneralRequest
                    = TranslateGeneralRequest.builder()
                    .formatType("text")
                    .sourceLanguage("zh")
                    .targetLanguage("en")
                    .sourceText(labelName)
                    .scene("general").build();

            TranslateGeneralResponse respond = client.translateGeneral(translateGeneralRequest).get();
            String englishName =
                    StringBaseOpt.castObjectToString(
                            respond.getBody().getData().toMap().get("Translated"));
            //System.out.println(englishName);
            int nPos = englishName.indexOf(';');
            if (nPos > 0) {
                englishName = englishName.substring(0, nPos);
            }
            return englishName;
        }catch (Exception e) {
            throw new ObjectException(I18nSupport.getMessage("error.704.aliyun_translate_failed"), e);
        }
    }

    @Override
    public LeftRightPair<String, String> translateLabel(String labelName) {
        String english = translate(labelName);
        if(StringUtils.isBlank(english)){
            return LeftRightPair.of(labelName, labelName);
        }
        english = english.replaceAll(" ", "_");
        String columnName = english.toUpperCase(Locale.ROOT);
        return LeftRightPair.of(columnName, FieldType.mapPropName(columnName));
    }

}
