package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.po.ResourceInfo;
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
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public abstract class FtpOperationUtil {

    private static final Map<ResourceInfo, FTPClient> ftpClientPools = new ConcurrentHashMap<>(16);

    @Autowired
    protected MetaDataCache metaDataCache;

    public FTPClient getFtp(ResourceInfo ftpService) throws IOException {
        FTPClient ftpClient = ftpClientPools.computeIfAbsent(ftpService, key -> {
            try {
                return connectFtp(key);
            } catch (RuntimeException e) {
                throw e;
            }
        });
        if (!ftpClient.isConnected()) {
            reconnect(ftpClient, ftpService);
        }
        try {
            ftpClient.sendNoOp();
        } catch (IOException io) {
            reconnect(ftpClient, ftpService);
        }
        ftpClient.changeWorkingDirectory("/");
        return ftpClient;
    }

    private void reconnect(FTPClient ftp, ResourceInfo ftpService) throws IOException {
        String ftpUrl = ftpService.getResourceUrl();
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
        int reply;
        if (hasProxy) {
            ftp.setProxy(proxy);
        }
        ftp.connect(ftpUrl, ftpPort);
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

    private FTPClient connectFtp(ResourceInfo ftpService) {
        if (ftpService == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.604.ftp_service_not_found"));
        }
        try {
            FTPClient ftp = new FTPClient();
            reconnect(ftp, ftpService);
            return ftp;
        } catch (IOException e) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.611.ftp_login_failed_with_reason", e.getMessage()), e);
        }
    }

    public static String mergeFileName(final ResourceInfo ftpService, final String filePath, final String fileName) {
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
