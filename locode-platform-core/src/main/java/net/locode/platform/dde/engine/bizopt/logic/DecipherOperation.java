package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.ByteBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.security.AESSecurityUtils;
import com.centit.support.security.SM2Util;
import com.centit.support.security.SM4Util;
import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.codec.binary.Base64;
import org.apache.commons.codec.binary.Hex;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

@Service("decipherOperation")
public class DecipherOperation implements BizOperation {

    @Autowired
    private MessageSource messageSource;

    /**
     * type: decipher
     * 解密： 对数据进行解密
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * decipherObject: "解密对象：field ｜ file ｜ data ： 字段｜文件｜数据集",
     * cipherField: "待解密的字段 cipherType = field",
     * encodeType ： "待解密的字段 编码方式 raw | base64 | hex"
     * plainField: "解密后的添加的明文字段 cipherType = filed",
     * algorithm : "加密算法：AES | SM2 | SM4 | AES_CBC | SM4_CBC",
     * password: "密码 algorithm = AES_CBC | SM4_CBC 密码长度为32bytes",
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 加密后的数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Object cipherData = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if (cipherData == null){
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
        }
        //AES / SM4
        String cipherObject = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "decipherObject", "data");
        String encodeType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "encodeType", "raw");
        String algorithm = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "algorithm", "AES");
        String password = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "password", "");
        //解密数据 cipherData ，数据 data
        if("data".equals(cipherObject)) {
            byte[] cipherBytes = decodeBytes(cipherData, encodeType);
            byte[] objectText = decipherBytes(cipherBytes, algorithm, password);
            //整个数据集都是以json形式存储的
            bizModel.putDataSet(bizOptNode.getId(), JSON.parse(new String(objectText)));
            return BizOptUtil.createResponseSuccessData(1);
        } else {
            String plainField , cipherField;
            if("file".equals(cipherObject)) {
                plainField = ConstantValue.FILE_CONTENT;
                cipherField = ConstantValue.FILE_CONTENT; //文件密文字段
            } else {
                plainField = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "plainField", "");
                cipherField = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "cipherField", "");
            }
            if (StringUtils.isBlank(plainField) || StringUtils.isBlank(cipherField)) {
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new String[]{"plainField | cipherField"}, dataOptContext.getLocale()));
            }
            List<Map<String, Object>> encryptData = DataSetOptUtil.objectToDataList(cipherData);
            if(encryptData.isEmpty()){
                return BizOptUtil.createResponseSuccessData(0);
            }
            String dataSetType = DataSetOptUtil.getDataSetType(cipherData);
            for(Map<String, Object> map : encryptData){
                Object mw = map.get(cipherField);
                if(mw!=null){
                    byte[] cipherBytes = decodeBytes(mw, encodeType);
                    byte[] objectText = decipherBytes(cipherBytes, algorithm, password);
                    if("file".equals(cipherObject)) {
                        map.put(plainField, objectText);
                    } else {
                        map.put(plainField, JSON.parse(StringBaseOpt.castObjectToString(objectText)));
                    }
                }
            }
            if(DataSetOptUtil.DATA_SET_TYPE_TABLE.equals(dataSetType)){
                bizModel.putDataSet(bizOptNode.getId(), encryptData);
            } else {
                bizModel.putDataSet(bizOptNode.getId(), encryptData.get(0));
            }
            return BizOptUtil.createResponseSuccessData(encryptData.size());
        }
    }

    private byte[] decipherBytes(byte[] cipherBytes, String algorithm, String password) throws Exception {
        byte[] objectText;
        switch (algorithm){
            case "SM4":
                objectText = SM4Util.decryptEcbPadding(password.getBytes(StandardCharsets.UTF_8),
                        cipherBytes);
                break;
            case "AES_CBC": {
                Pair<byte[], byte[]> keyAndIv = SecurityOptUtils.makeCbcKey(password, "AES");
                objectText = AESSecurityUtils.decryptAsCBCType(cipherBytes,
                        keyAndIv.getKey(), keyAndIv.getValue());
            }
            break;
            case "SM4_CBC": {
                Pair<byte[], byte[]> keyAndIv = SecurityOptUtils.makeCbcKey(password, "SM4");
                objectText = SM4Util.decryptAsCBCType(cipherBytes,
                        keyAndIv.getKey(), keyAndIv.getValue());
            }
            break;
            case "SM2":
                objectText = SM2Util.decryptUserPrivateKey(cipherBytes, password);
                break;
            case "AES":
            default:
                objectText = AESSecurityUtils.decrypt(cipherBytes, password);
                break;
        }
        return objectText;
    }

    private byte[] decodeBytes(Object cipherData, String encodeType) {
        switch (encodeType) {
            case "base64": {
                String cipherText = StringBaseOpt.castObjectToString(cipherData);
                return Base64.decodeBase64(cipherText);
            }
            case "hex": {
                try {
                    String cipherText = StringBaseOpt.castObjectToString(cipherData);
                    return Hex.decodeHex(cipherText);
                } catch (Exception e) {
                    throw new ObjectException(ObjectException.ILLEGALACCESS_EXCEPTION,
                            "HEX解码失败" +e.getMessage(), e);
                }
            }
            case "raw":
            default:
                return ByteBaseOpt.castObjectToBytes(cipherData);
        }
    }
}
