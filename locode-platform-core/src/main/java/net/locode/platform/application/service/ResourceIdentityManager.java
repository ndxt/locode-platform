package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationDocument;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.LinkedHashSet;
import java.util.Set;

/** 文件节点身份只用于 workspace；领域操作必须先解析为工件身份，再执行原有授权。 */
@Service
public class ResourceIdentityManager {
    public static final String APPLICATION_HEADER = "X-Locode-Application-Id";
    public static final String KIND_HEADER = "X-Locode-Reference-Kind";

    @Autowired
    private ApplicationDocumentManager documentManager;

    public String resolve(HttpServletRequest request, String fileType, String reference) {
        return resolve(request.getHeader(APPLICATION_HEADER), request.getHeader(KIND_HEADER), fileType, reference);
    }

    public String resolve(String applicationId, String kind, String fileType, String reference) {
        if (StringUtils.isBlank(reference)) throw invalid("资源 ID 不能为空");
        String refKind = StringUtils.defaultIfBlank(kind, "legacy");
        if (!Set.of("node", "resource", "legacy").contains(refKind)) throw invalid("无效的资源引用种类");
        if (StringUtils.isBlank(applicationId)) {
            if ("node".equals(refKind)) throw invalid("节点引用缺少应用范围，请从编辑器重新打开");
            return reference;
        }
        if ("resource".equals(refKind)) return reference;
        JSONObject document = documentManager.getDocumentJson(applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        JSONObject tree = document == null ? null : document.getJSONObject("fileTree");
        JSONArray nodes = tree == null ? null : tree.getJSONArray("nodes");
        Set<String> matches = new LinkedHashSet<>();
        boolean wrongType = false;
        if (nodes != null) for (int i = 0; i < nodes.size(); i++) {
            JSONObject node = nodes.getJSONObject(i);
            boolean matched = reference.equals(node.getString("id")) ||
                    (!"node".equals(refKind) && reference.equals(node.getString("remoteId")));
            if (!matched) continue;
            if (!"file".equals(node.getString("type")) || !accepts(fileType, node.getString("fileType"))) {
                wrongType = true;
                continue;
            }
            String remoteId = node.getString("remoteId");
            if (StringUtils.isBlank(remoteId)) throw missing();
            matches.add(remoteId);
        }
        if (wrongType || matches.size() > 1) throw invalid("资源引用类型不匹配或身份存在歧义，请从编辑器重新选择");
        if (matches.size() == 1) return matches.iterator().next();
        if ("node".equals(refKind)) throw missing();
        // 已有工件直链可以不在工作区中登记；调用者必须验证所属应用及原有权限。
        return reference;
    }

    public static boolean hasReferenceHeaders(HttpServletRequest request) {
        return StringUtils.isNotBlank(request.getHeader(APPLICATION_HEADER)) ||
                StringUtils.isNotBlank(request.getHeader(KIND_HEADER));
    }

    public static void assertApplication(HttpServletRequest request, String actualApplicationId) {
        String expected = request.getHeader(APPLICATION_HEADER);
        if (StringUtils.isNotBlank(expected) && !expected.equals(actualApplicationId)) throw missing();
    }

    private static boolean accepts(String expected, String actual) {
        return expected.equals(actual) || ("page".equals(expected) && Set.of("mobile", "react-page").contains(StringUtils.defaultString(actual)));
    }

    public static ObjectException missing() {
        return new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "资源不存在或已删除；旧节点链接请从编辑器重新打开");
    }

    private static ObjectException invalid(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
