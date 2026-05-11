package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.ByteBaseOpt;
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
import org.apache.commons.lang3.tuple.MutablePair;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

@Service("encryptOperation")
public class EncryptOperation  implements BizOperation {

    @Autowired
    private MessageSource messageSource;

    /**
     * type: encrypt
     * 加密： 对数据进行加密
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * encryptObject: "加密对象：field ｜ file ｜ data ： 字段｜文件｜数据",
     * plainField: "待加密的字段 cipherType = filed",
     * cipherField: "加密后的添加的密文字段 cipherType = filed",
     * algorithm : "加密算法：AES | SM2 | SM4 | AES_CBC | SM4_CBC",
     * password: "密码 algorithm = AES_CBC | SM4_CBC 密码长度为32bytes",
     * encodeType ： "raw | base64 | hex"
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
        //AES / SM4 / AES_CBC (CBC)  / SM4(EBC) / SM4_CBC(CBC)
        String algorithm = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "algorithm", "AES");
        String password = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "password", "");
        String encryptObject = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "encryptObject", "data");
        // raw hex base64
        String encodeType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "encodeType", "raw");
        //解密数据 cipherData ，数据 data
        if("data".equals(encryptObject)) {
            byte[] cipherText = encryptData(JSON.toJSONString(cipherData).getBytes(StandardCharsets.UTF_8), algorithm, password);
            bizModel.putDataSet(bizOptNode.getId(), encodeBytes(cipherText, encodeType).getRight());
            return BizOptUtil.createResponseSuccessData(1);
        } else {
            String plainField , cipherField;
            if("file".equals(encryptObject)) {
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
                Object mw = map.get(plainField);
                if(mw!=null){
                    byte[] cipherText = encryptData(ByteBaseOpt.castObjectToBytes(mw), algorithm, password);
                    Pair<Integer, Object> data = encodeBytes(cipherText, encodeType);
                    map.put(cipherField, data.getRight());
                    if("file".equals(encryptObject)) {
                        map.put(ConstantValue.FILE_SIZE, data.getLeft());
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

    private byte[] encryptData(byte[] plainBytes, String algorithm, String password) throws Exception {
        byte[] cipherText;
        switch (algorithm) {
            case "SM4":
                cipherText = SM4Util.encryptEcbPadding(password.getBytes(StandardCharsets.UTF_8), plainBytes);
                break;
            case "AES_CBC": {
                Pair<byte[], byte[]> keyAndIv = SecurityOptUtils.makeCbcKey(password, "AES");
                cipherText = AESSecurityUtils.encryptAsCBCType(plainBytes,
                        keyAndIv.getKey(), keyAndIv.getValue());
            }
            break;
            case "SM4_CBC": {
                Pair<byte[], byte[]> keyAndIv = SecurityOptUtils.makeCbcKey(password, "SM4");
                cipherText = SM4Util.encryptAsCBCType(plainBytes,
                        keyAndIv.getKey(), keyAndIv.getValue());
            }
            break;
            case "SM2":
                cipherText = SM2Util.encryptUsePublicKey(plainBytes, password);
                break;
            case "AES":
            default:
                cipherText = AESSecurityUtils.encrypt(plainBytes, password);
                break;
        }
        return cipherText;
    }

    private Pair<Integer, Object> encodeBytes(byte[] bytes, String encodeType) {
        return switch (encodeType) {
            case "base64" -> {
                String base64String = Base64.encodeBase64String(bytes); //new String(Base64.encodeBase64(cipherText))
                yield new MutablePair<>(base64String.length(), base64String);
            }
            case "hex" -> {
                String HexString = String.valueOf(Hex.encodeHex(bytes));
                yield new MutablePair<>(HexString.length(), HexString);
            }
            default -> new MutablePair<>(bytes.length, bytes);
        };
    }
}
