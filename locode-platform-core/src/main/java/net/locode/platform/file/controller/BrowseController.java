package net.locode.platform.file.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.controller.BaseController;
import org.apache.commons.lang3.tuple.ImmutableTriple;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * 文件按路径浏览代替老版本的view
 * @author codefan@sina.com
 */
@Controller
@RequestMapping("/file/browse")
@Tag(name = "文件下载", description = "文件下载")
public class BrowseController extends BaseController {

    private static final Logger logger = LoggerFactory.getLogger(BrowseController.class);
    @Autowired
    private FileManager fileManager;

    @Autowired
    private FileLibraryManager fileLibraryManager;

    @Autowired
    protected FileStore fileStore;

    public static ImmutableTriple<String, List<String>, String> splitFileUri(String uri) {
        String[] uriPieces = uri.split("/");
        int i = 0, n = uriPieces.length;
        while (i < n && !"browse".equals(uriPieces[i])) {
            i++;
        }
        i++;
        if (i >= n-1) {
            return null;
        }
        String libCode = URLDecoder.decode(uriPieces[i],  StandardCharsets.UTF_8);// TOP_UNIT FILE_LIBRARY
        i++;
        List<String> path = new ArrayList<>();
        for (; i < n - 1; i++){
            path.add(URLDecoder.decode(uriPieces[i], StandardCharsets.UTF_8));
        }
        return new ImmutableTriple<>(libCode,
                path, URLDecoder.decode(uriPieces[n - 1], StandardCharsets.UTF_8));
    }

    @RequestMapping(value = "/**", method = RequestMethod.GET)
    @Operation(summary = "根据文件路径预览文件，/file/browse/{libraryId}/{path}/{...subPath}/{filename.ext}")
    public void previewLastVersionFile(HttpServletRequest request, HttpServletResponse response) {
        // 设置缓存控制头，例如 "Cache-Control: private, max-age=604800" //一周 604800 一个与 3794400 一小时 3600
        response.setHeader("Cache-Control", "private, max-age=3600");
        String uri = request.getRequestURI();
        ImmutableTriple<String, List<String>, String> t = splitFileUri(uri);
        if(t == null){
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, I18nSupport.getMessage("error.604.file_info_not_found"));
        }
        FileInfo fileInfo = fileManager.getLastVersionFileByPath(t.getLeft() ,
                t.getMiddle(), t.getRight());
        if(fileInfo == null){
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, I18nSupport.getMessage("error.604.file_info_not_found"));
        }
        DownloadController.viewFileInBrowser(fileManager, fileLibraryManager, fileStore,
                fileInfo, request, response);
    }

}
