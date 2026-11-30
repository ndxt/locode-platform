package net.locode.platform.file.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.FileLibraryPaths;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.session.SessionDataUtils;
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
    private FileFolderManager fileFolderManager;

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
        String libCode = decodeSegment(uriPieces[i]);// TOP_UNIT FILE_LIBRARY
        i++;
        List<String> path = new ArrayList<>();
        for (; i < n - 1; i++){
            path.add(decodeSegment(uriPieces[i]));
        }
        return new ImmutableTriple<>(libCode,
                path, decodeSegment(uriPieces[n - 1]));
    }

    private static String decodeSegment(String segment) {
        // URL paths are not form data: an unescaped '+' is a literal plus, not a space.
        String decoded = URLDecoder.decode(segment.replace("+", "%2B"), StandardCharsets.UTF_8);
        FileLibraryPaths.validateSegment(decoded);
        return decoded;
    }

    @RequestMapping(value = "/**", method = RequestMethod.GET)
    @Operation(summary = "根据文件路径预览文件，/file/browse/{libraryId}/{path}/{...subPath}/{filename.ext}")
    public void previewLastVersionFile(HttpServletRequest request, HttpServletResponse response) {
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
        fileFolderManager.checkWebAccessFilePower(SessionDataUtils.getSessionUser(request), fileInfo);
        String entityTag = UploadDownloadUtils.entityTag(fileInfo.getFileId() + "\n"
                + fileInfo.getFileMd5() + "\n" + fileInfo.getPreviewFileMd5() + "\n" + fileInfo.getFileName());
        UploadDownloadUtils.revalidate(response, entityTag);
        if (UploadDownloadUtils.notModified(request, response, entityTag)) return;
        DownloadController.viewFileInBrowser(fileManager, fileLibraryManager, fileFolderManager, fileStore,
                fileInfo, request, response, true);
    }

}
