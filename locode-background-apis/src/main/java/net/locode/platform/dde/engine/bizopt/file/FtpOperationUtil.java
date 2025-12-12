package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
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
        FTPClient ftpClient = ftpClientPools.get(ftpService);
        if (ftpClient == null) {
            ftpClient = connectFtp(ftpService);
            ftpClientPools.put(ftpService, ftpClient);
        }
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ftp代理设置不正确，：" + e.getMessage(), e);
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
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ftp登录用户名密码设置不正确！");
            }
        }
        ftp.setFileType(FTP.BINARY_FILE_TYPE);
        reply = ftp.getReplyCode();
        if (!FTPReply.isPositiveCompletion(reply)) {
            ftp.disconnect();
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "登录ftp服务失败！");
        }
        ftp.enterLocalPassiveMode();
    }

    private FTPClient connectFtp(ResourceInfo ftpService) {
        if (ftpService == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ftp服务资源找不到，资源ID" + ftpService.getResourceId());
        }
        try {
            FTPClient ftp = new FTPClient();
            reconnect(ftp, ftpService);
            return ftp;
        } catch (IOException e) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "登录ftp服务失败，：" + e.getMessage(), e);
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
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ftp文件名编码设置不正确，：" + e.getMessage(), e);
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
