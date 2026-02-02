package net.locode.platform.ai.controller;

import com.centit.support.algorithm.ZipCompressor;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import org.apache.commons.compress.archivers.zip.ZipArchiveOutputStream;
import org.apache.commons.lang3.StringUtils;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

@Controller
@RequestMapping("/ai/download")
@Tag(name = "AI提示词下载服务")
public class AIPromptController extends BaseController {

    private static final String PROMPT_BASE = "prompt/";
    private static final String TEMPLATE_BASE = "template/";
    private static final String PROMPT_PATTERN = "classpath*:" + PROMPT_BASE + "**/*";
    private static final String TEMPLATE_PATTERN = "classpath*:" + TEMPLATE_BASE + "**/*";
    private static final String ALL_ZIP_NAME = "ai-prompts-templates.zip";

    private final PathMatchingResourcePatternResolver resourceResolver = new PathMatchingResourcePatternResolver();

    @GetMapping("/prompt/{promptId}")
    @Operation(summary = "下载提示词文件", description = "按相对路径下载 prompt 目录下的文件")
    public void downloadPrompt(
            @Parameter(description = "promptId:[funcDesc,JSONTransformer,ParamDriverSql,roleFormula,tableStruct,...]",
                    required = true)
            @PathVariable("promptId") String promptId,
            HttpServletRequest request,
            HttpServletResponse response) throws IOException {
        Resource resource = requireResource(PROMPT_BASE + promptId + ".md");
        String filename = promptId+".md";
        try (InputStream inputStream = resource.getInputStream()) {
            UploadDownloadUtils.downloadFile(inputStream, filename, request, response);
        }
    }

    @GetMapping("/template/{templateId}")
    @Operation(summary = "下载模板文件", description = "按相对路径下载 template 目录下的文件")
    public void downloadTemplate(
            @Parameter(description = "template[dictionary,modules,optFlowExample,...]", required = true)
            @PathVariable("templateId") String templateId,
            HttpServletRequest request,
            HttpServletResponse response) throws IOException {
        Resource resource = requireResource(TEMPLATE_BASE + templateId + ".json");
        String filename = templateId+".json";
        try (InputStream inputStream = resource.getInputStream()) {
            UploadDownloadUtils.downloadFile(inputStream, filename, request, response);
        }
    }

    @GetMapping("/nodeParams/{nodeId}")
    @Operation(summary = "下载模板文件", description = "按相对路径下载 template 目录下的文件")
    public void downloadNodeParams(
            @Parameter(description = "nodeId[append,map,branch,...]", required = true)
            @PathVariable("nodeId") String nodeId,
            HttpServletRequest request,
            HttpServletResponse response) throws IOException {
        Resource resource = requireResource("template/nodeCallParams/" + nodeId + ".json");
        String filename = nodeId+".json";
        try (InputStream inputStream = resource.getInputStream()) {
            UploadDownloadUtils.downloadFile(inputStream, filename, request, response);
        }
    }

    @GetMapping("/all")
    @Operation(summary = "下载所有提示词与模板", description = "打包下载 prompt 和 template 目录下的全部文件")
    public void downloadAll(HttpServletRequest request, HttpServletResponse response) throws IOException {
        List<ResourceEntry> entries = new ArrayList<>();
        entries.addAll(resolveEntries(PROMPT_PATTERN, PROMPT_BASE));
        entries.addAll(resolveEntries(TEMPLATE_PATTERN, TEMPLATE_BASE));
        if (entries.isEmpty()) {
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, "资源文件不存在");
        }
        entries.sort(Comparator.comparing(entry -> entry.entryName));

        byte[] zipBytes = buildZip(entries);
        try (InputStream inputStream = new ByteArrayInputStream(zipBytes)) {
            UploadDownloadUtils.downloadFile(inputStream, ALL_ZIP_NAME, request, response);
        }
    }

    private ClassPathResource requireResource(String resourcePath) {
        ClassPathResource resource = new ClassPathResource(resourcePath);
        if (!resource.exists() || !resource.isReadable()) {
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, "找不到资源文件");
        }
        return resource;
    }

    private List<ResourceEntry> resolveEntries(String pattern, String baseDir) throws IOException {
        List<ResourceEntry> entries = new ArrayList<>();
        Resource[] resources = resourceResolver.getResources(pattern);
        for (Resource resource : resources) {
            if (!resource.exists() || !resource.isReadable()) {
                continue;
            }
            String entryName = resolveEntryName(resource, baseDir);
            if (StringUtils.isBlank(entryName) || entryName.endsWith("/")) {
                continue;
            }
            entries.add(new ResourceEntry(entryName, resource));
        }
        return entries;
    }

    private String resolveEntryName(Resource resource, String baseDir) throws IOException {
        String url = resource.getURL().toString().replace('\\', '/');
        int index = url.lastIndexOf(baseDir);
        if (index >= 0) {
            return url.substring(index);
        }
        String filename = resource.getFilename();
        return filename == null ? null : baseDir + filename;
    }

    private byte[] buildZip(List<ResourceEntry> entries) throws IOException {
        ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
        try (ZipArchiveOutputStream out = ZipCompressor.convertToZipOutputStream(outputStream)) {
            for (ResourceEntry entry : entries) {
                try (InputStream inputStream = entry.resource.getInputStream()) {
                    ZipCompressor.compressFile(inputStream, entry.entryName, out, "");
                }
            }
        }
        return outputStream.toByteArray();
    }

    private static final class ResourceEntry {
        private final String entryName;
        private final Resource resource;

        private ResourceEntry(String entryName, Resource resource) {
            this.entryName = entryName;
            this.resource = resource;
        }
    }
}
