package net.locode.platform.dde.engine.bizopt.file;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册文件操作组件
 * @author codefan@sina.com
 */
@Component
public class AFileOperationRegister {

    @Autowired
    protected BizOptFlow bizOptFlow;

    @Autowired
    @Qualifier("excelImportOperation")
    protected ExcelImportOperation excelImportOperation;

    @Autowired
    @Qualifier("excelExportOperation")
    protected ExcelExportOperation excelExportOperation;

    @Autowired
    @Qualifier("zipUnzipOperation")
    protected ZipUnzipOperation zipUnzipOperation;

    @Autowired
    @Qualifier("docReportOperation")
    protected DocReportOperation docReportOperation;

    @Autowired
    @Qualifier("waterMarkOperation")
    protected WaterMarkOperation waterMarkOperation;

    @Autowired
    @Qualifier("qrCodeOperation")
    protected QrCodeOperation qrCodeOperation;

    @Autowired
    @Qualifier("loadFileOperation")
    protected LoadFileOperation loadFileOperation;

    @Autowired
    @Qualifier("saveFileOperation")
    protected SaveFileOperation saveFileOperation;

    @Autowired
    @Qualifier("deleteFileOperation")
    protected DeleteFileOperation deleteFileOperation;

    @Autowired
    @Qualifier("authFileAccessOperation")
    protected AuthFileAccessOperation authFileAccessOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("excelIn", excelImportOperation);
        bizOptFlow.registerOperation("excelOut", excelExportOperation);
        bizOptFlow.registerOperation("zip", zipUnzipOperation);
        bizOptFlow.registerOperation("report", docReportOperation);
        bizOptFlow.registerOperation("waterMark", waterMarkOperation);
        bizOptFlow.registerOperation("qrCode", qrCodeOperation);
        bizOptFlow.registerOperation("fileLoad", loadFileOperation);
        bizOptFlow.registerOperation("fileSave", saveFileOperation);
        bizOptFlow.registerOperation("fileDelete", deleteFileOperation);
        bizOptFlow.registerOperation("fileAuth", authFileAccessOperation);
    }
}
