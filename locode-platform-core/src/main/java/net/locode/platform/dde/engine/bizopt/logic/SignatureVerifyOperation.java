package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.algorithm.ByteBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.security.SM2Util;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.codec.binary.Base64;
import org.apache.commons.lang3.StringUtils;
import org.bouncycastle.util.encoders.Hex;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.InputStream;

@Service("signatureVerifyOperation")
public class SignatureVerifyOperation  implements BizOperation {

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: signature
     * 数据签名与验证
     * dataType : "file | data",
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名：待签名或者验证的数据"
     * },
     * optType: "sign | verify",
     * algorithm : "SM2_WITH_SM3 目前只有这一个算法",
     * password: "签名时是私钥，验证时是公钥",
     * encodeType: "签名值编码方式 raw | base64 | hex",
     * signatureValue : "签名值，只有验证时有这个值 optType = verify"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 签名或者验证结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        //SM2_WITH_SM3
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String dataType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "dataType", "data");
        Object dataSet;
        if ("file".equalsIgnoreCase(dataType)) {
            FileDataSet fileDataSet = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "file");
            try (InputStream inputStream = fileDataSet.getFileInputStream()) {
                if (inputStream != null) {
                    byte[] bytes = com.centit.support.file.FileIOOpt.readBytesFromInputStream(inputStream);
                    dataSet = bytes;
                } else {
                    dataSet = null;
                }
            }
        } else {
            dataSet = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        }
        if (dataSet == null) {
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
        }
        String password = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "password", "");
        if(StringUtils.isBlank(password)){
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"password"}, dataOptContext.getLocale()));
        }
        String encodeType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "encodeType", "HEX").toUpperCase();
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", "sign");
        //SM2_WITH_SM3
        // String signatureType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "signatureType", "SM2_WITH_SM3");
        if("verify".equalsIgnoreCase(optType)){
            Object signatureValue = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "signatureValue", "");
            if(signatureValue == null){
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new String[]{"signatureValue"}, dataOptContext.getLocale()));
            }
            byte[] signatureBytes = switch (encodeType) {
                case "BASE64" -> Base64.decodeBase64(StringBaseOpt.castObjectToString(signatureValue));
                case "RAW" -> ByteBaseOpt.castObjectToBytes(signatureValue);
                default -> Hex.decode(StringBaseOpt.castObjectToString(signatureValue));
            };
            boolean succeed = SM2Util.verify(ByteBaseOpt.castObjectToBytes(dataSet), password, signatureBytes);
            bizModel.putDataSet(bizOptNode.getId(), succeed);
            return BizOptUtil.createResponseSuccessData(1);
        } else {
            byte[] signatureBytes = SM2Util.sign(ByteBaseOpt.castObjectToBytes(dataSet), password);
            Object signatureValue = switch (encodeType) {
                case "BASE64" -> Base64.encodeBase64String(signatureBytes);
                case "RAW" -> signatureBytes;
                default -> Hex.toHexString(signatureBytes);
            };
            bizModel.putDataSet(bizOptNode.getId(), signatureValue);
            return BizOptUtil.createResponseSuccessData(1);
        }
    }
}
