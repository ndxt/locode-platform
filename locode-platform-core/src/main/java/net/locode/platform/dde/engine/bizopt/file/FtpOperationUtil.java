package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.net.ftp.FTP;
import org.apache.commons.net.ftp.FTPClient;
import org.apache.commons.net.ftp.FTPReply;
import org.springframework.beans.factory.annotation.Autowired;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

public abstract class FtpOperationUtil {

    @Autowired
    protected MetaDataCache metaDataCache;

    public FTPClient getFtp(DataService ftpService) throws IOException {
        // FTPClient 不是线程安全对象，不能按可变 DataService 放入全局 Map 与多个 DDE
        // 请求共享。FTP 节点使用短生命周期客户端，并由调用方 finally 关闭。
        FTPClient ftpClient = connectFtp(ftpService);
        ftpClient.changeWorkingDirectory("/");
        return ftpClient;
    }

    public FTPClient getFtp(DataService ftpService, long timeoutMillis) throws IOException {
        FTPClient ftpClient = connectFtp(ftpService, timeoutMillis);
        ftpClient.changeWorkingDirectory("/");
        return ftpClient;
    }

    public static void closeFtp(FTPClient ftpClient) {
        if (ftpClient == null) {
            return;
        }
        try {
            if (ftpClient.isConnected()) {
                try {
                    ftpClient.logout();
                } finally {
                    ftpClient.disconnect();
                }
            }
        } catch (IOException ignored) {
            // 关闭阶段不覆盖业务异常。
        }
    }

    private void reconnect(FTPClient ftp, DataService ftpService, long timeoutMillis) throws IOException {
        String ftpUrl = ftpService.getServiceUrl();
        int ftpPort = NumberBaseOpt.castObjectToInteger(
            ftpService.getExtProp("ftpPort"), 21);
        String proxyHost = StringBaseOpt.castObjectToString(ftpService.getExtProp("proxyHost"));
        boolean hasProxy = StringUtils.isNotBlank(proxyHost);
        Proxy proxy = null;
        try {
            if (hasProxy) {
                String proxyType = StringBaseOpt.castObjectToString(ftpService.getExtProp("proxyType"));
                Proxy.Type type = "direct".equalsIgnoreCase(proxyType) ? Proxy.Type.DIRECT :
                    ("socks".equalsIgnoreCase(proxyType) ? Proxy.Type.SOCKS : Proxy.Type.HTTP);
                int proxyPort = NumberBaseOpt.castObjectToInteger(
                    ftpService.getExtProp("proxyPort"), 8080);
                proxy = new Proxy(type,
                    new InetSocketAddress(InetAddress.getByName(proxyHost), proxyPort));
            }
        } catch (UnknownHostException e) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.611.ftp_proxy_config_error", e.getMessage()), e);
        }
        String controlEncoding = StringBaseOpt.castObjectToString(ftpService.getExtProp("controlEncoding"));
        if (StringUtils.isNotBlank(controlEncoding)) {
            ftp.setControlEncoding(controlEncoding);
        }
        if (timeoutMillis >= 0) {
            int timeout = (int) Math.min(Integer.MAX_VALUE, Math.max(1L, timeoutMillis));
            ftp.setConnectTimeout(timeout);
            ftp.setDefaultTimeout(timeout);
        }
        int reply;
        if (hasProxy) {
            ftp.setProxy(proxy);
        }
        ftp.connect(ftpUrl, ftpPort);
        if (timeoutMillis >= 0) {
            int timeout = (int) Math.min(Integer.MAX_VALUE, Math.max(1L, timeoutMillis));
            ftp.setSoTimeout(timeout);
            ftp.setDataTimeout(Duration.ofMillis(timeout));
        }
        if (StringUtils.isNotBlank(ftpService.getUsername())) {
            boolean loginSuccess = ftp.login(ftpService.getUsername(), ftpService.getClearPassword());
            if (!loginSuccess) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("dde.611.ftp_login_user_password_error"));
            }
        }
        ftp.setFileType(FTP.BINARY_FILE_TYPE);
        reply = ftp.getReplyCode();
        if (!FTPReply.isPositiveCompletion(reply)) {
            ftp.disconnect();
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.611.ftp_login_failed"));
        }
        ftp.enterLocalPassiveMode();
    }

    private FTPClient connectFtp(DataService ftpService) {
        return connectFtp(ftpService, -1L);
    }

    private FTPClient connectFtp(DataService ftpService, long timeoutMillis) {
        if (ftpService == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.604.ftp_service_not_found"));
        }
        FTPClient ftp = new FTPClient();
        try {
            reconnect(ftp, ftpService, timeoutMillis);
            return ftp;
        } catch (IOException e) {
            closeFtp(ftp);
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.611.ftp_login_failed_with_reason", e.getMessage()), e);
        } catch (RuntimeException e) {
            closeFtp(ftp);
            throw e;
        }
    }

    public static String mergeFileName(final DataService ftpService, final String filePath, final String fileName) {
        String pathEncoding = StringBaseOpt.castObjectToString(ftpService.getExtProp("pathEncoding"));
        String enFileName, enFilePath=null;
        if (StringUtils.isNotBlank(pathEncoding)) {
            try {
                if(StringUtils.isNotBlank(filePath)) {
                    enFilePath = new String(filePath.getBytes(pathEncoding), StandardCharsets.ISO_8859_1);
                }
                enFileName = new String(fileName.getBytes(pathEncoding), StandardCharsets.ISO_8859_1);
            } catch (Exception e) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("dde.611.ftp_filename_encoding_error", e.getMessage()), e);
            }
        } else {
            enFilePath = filePath;
            enFileName = fileName;
        }
        if(StringUtils.isNotBlank(enFilePath)) {
            if (filePath.endsWith("/")) {// || filePath.endsWith("\\")
                return enFilePath + enFileName;
            } else {
                return enFilePath + "/" + enFileName;
            }
        }
        return enFileName;
    }
}
