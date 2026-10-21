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
    @Qualifier("markAndShadeOperation")
    protected MarkAndShadeOperation markAndShadeOperation;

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

    @Autowired
    @Qualifier("docToPdfOperation")
    protected DocToPdfOperation docToPdfOperation;

    @Autowired
    @Qualifier("ftpUploadOperation")
    protected FtpUploadOperation ftpUploadOperation;

    @Autowired
    @Qualifier("ftpDownloadOperation")
    protected FtpDownloadOperation ftpDownloadOperation;

    @Autowired
    @Qualifier("mergeFileOperation")
    protected MergeFileOperation mergeFileOperation;

    @Autowired
    @Qualifier("readCsvOperation")
    protected ReadCsvOperation readCsvOperation;

    @Autowired
    @Qualifier("readObjectFileOperation")
    protected ReadObjectFileOperation readObjectFileOperation;

    @Autowired
    @Qualifier("sqliteExportOperation")
    protected SqliteExportOperation sqliteExportOperation;

    @Autowired
    @Qualifier("sqliteImportOperation")
    protected SqliteImportOperation sqliteImportOperation;

    @Autowired
    @Qualifier("checkFileOperation")
    protected CheckFileOperation checkFileOperation;

    @Autowired
    @Qualifier("chartImageOperation")
    protected ChartImageOperation chartImageOperation;

    @Autowired
    @Qualifier("writeCsvOperation")
    protected WriteCsvOperation writeCsvOperation;

    @Autowired
    @Qualifier("writeObjectFileOperation")
    protected WriteObjectFileOperation writeObjectFileOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("excelIn", excelImportOperation);
        bizOptFlow.registerOperation("excelOut", excelExportOperation);
        bizOptFlow.registerOperation("zip", zipUnzipOperation);
        bizOptFlow.registerOperation("report", docReportOperation);
        bizOptFlow.registerOperation("markShade", markAndShadeOperation);
        bizOptFlow.registerOperation("qrCode", qrCodeOperation);
        bizOptFlow.registerOperation("fileLoad", loadFileOperation);
        bizOptFlow.registerOperation("fileSave", saveFileOperation);
        bizOptFlow.registerOperation("fileDelete", deleteFileOperation);
        bizOptFlow.registerOperation("fileAuth", authFileAccessOperation);
        bizOptFlow.registerOperation("chartImage", chartImageOperation);
        bizOptFlow.registerOperation("toPdf", docToPdfOperation);
        bizOptFlow.registerOperation("ftpUpload", ftpUploadOperation);
        bizOptFlow.registerOperation("ftpDownload", ftpDownloadOperation);
        bizOptFlow.registerOperation("fileCheck", checkFileOperation);
        bizOptFlow.registerOperation("fileMerge", mergeFileOperation);
        bizOptFlow.registerOperation("csvRead", readCsvOperation);
        bizOptFlow.registerOperation("csvWrite", writeCsvOperation);
        bizOptFlow.registerOperation("objRead", readObjectFileOperation);
        bizOptFlow.registerOperation("objWrite", writeObjectFileOperation);
        bizOptFlow.registerOperation("sqliteOut", sqliteExportOperation);
        bizOptFlow.registerOperation("sqliteIn", sqliteImportOperation);
    }
}
