package net.locode.platform.dde.engine.bizopt.file;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.framework.common.ResponseData;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service("qrCodeOperation")
public class QrCodeOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(QrCodeOperation.class);

    @Autowired
    private FileInfoOpt fileInfoOpt;

    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        return null;
    }
}
