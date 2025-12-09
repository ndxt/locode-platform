package net.locode.platform.dde.engine.bizopt.file;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service("docReportOperation")
public class DocReportOperation  implements BizOperation {

    @Autowired
    private FileInfoOpt fileInfoOpt;

    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        return null;
    }
}
