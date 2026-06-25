package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.RouteMetadata;
import net.locode.platform.dde.utils.ApiRouteTree;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.cache.RefreshableCache;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.ImmutablePair;
import org.apache.commons.lang3.tuple.Pair;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

@Service("routeMetadata")
@Transactional(rollbackFor = Exception.class)
public class RouteMetadataImpl implements RouteMetadata {
    protected static final Logger logger = LoggerFactory.getLogger(RouteMetadataImpl.class);
    /** 默认刷新周期（秒） */
    private static final long DEFAULT_FRESH_PERIOD = 900L;

    /**
     * 缓存API元数据树 ； applicationId -> apiRouteTree
     * 模式 B（refreshAfterWrite）：读不阻塞，过期返回旧值 + 后台刷新；配合主动 evict 保证发布即时生效。
     */
    private final RefreshableCache<String, ApiRouteTree> optTreeNodeCache;

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    public static List<String> parseRequestUrl(String uri) {
        String[] uriPieces = uri.split("/");
        List<String> path = new ArrayList<>();
        int i = 0, n = uriPieces.length;
        //过滤掉api前面的url，这些可能因为服务的配置不同而不同
        while (i < n && !"gateway".equals(uriPieces[i])) {
            i++;
        }
        i++;
        while (i < n){
            String piece = URLDecoder.decode(uriPieces[i], StandardCharsets.UTF_8);
            if(StringUtils.isNotBlank(piece)) {
                path.add(piece);
            }
            i++;
        }
        return path;
    }

    public static List<String> parseRouteUrl(String uri) {
        String[] uriPieces = uri.split("/");
        List<String> path = new ArrayList<>();
        for(String piece : uriPieces){
            if(StringUtils.isNotBlank(piece)) {
                path.add(piece);
            }
        }
        return path;
    }

    public RouteMetadataImpl() {
        optTreeNodeCache = RefreshableCache.refreshing(this::buildMetadataTree,
            DEFAULT_FRESH_PERIOD, 2 * 3600L, null);
    }

    private ApiRouteTree buildMetadataTree(String appId){
        if(StringUtils.isBlank(appId)) return null;
        JSONArray apiList = optApiInfoDao.listApiWithRoute(appId);
        if(apiList==null) return null;
        final ApiRouteTree routeTree = new ApiRouteTree();
        for (Object obj : apiList){
            if(obj instanceof JSONObject apiJson){
                //任务类型 G GET请求，P POST请求, U PUT请求(update) D：DELETE请求 ,
                // T 表示定时任务(Timer),M 表示消息触发 , S SUBROUTE 子模块
                String method = apiJson.getString("taskType");
                String routeUrl = apiJson.getString("routeUrl");
                String optApiId = apiJson.getString("optApiId");
                if(ConstantValue.TASK_TYPE_GET.equals(method)){
                    method = "GET";
                } else if(ConstantValue.TASK_TYPE_POST.equals(method)){
                    method = "POST";
                } else if(ConstantValue.TASK_TYPE_PUT.equals(method)){
                    method = "PUT";
                } else if(ConstantValue.TASK_TYPE_DELETE.equals(method)){
                    method = "DELETE";
                } else {
                    continue;
                }
                List<String> pieces = parseRouteUrl(routeUrl);
                ApiRouteTree apiNode = routeTree.fetchChildNode(method);
                for(String piece: pieces){
                    apiNode = apiNode.fetchChildNode(piece);
                }
                if(StringUtils.isBlank(apiNode.getOptApiId())){
                    apiNode.setOptApiId(optApiId);
                } else {
                    logger.error("API route url 冲突， url：{} optApiId：{} - {}", routeUrl, optApiId, apiNode.getOptApiId());
                }
            }
        }
        return routeTree;
    }

    /**
     * 失效指定应用的 API 路由树缓存（下次访问重建）。
     * @param applicationId 应用ID（缓存按 applicationId 为 key，注意不是 topUnit）
     */
    @Override
    public void rebuildMetadataTree(String applicationId){
        optTreeNodeCache.evictIdentifiedCache(applicationId);
    }

    @Override
    public Pair<String, List<String>> mapUrlToApiId(String url, String method) {
        List<String> pieces = parseRequestUrl(url);
        if(pieces.isEmpty()) return null;
        //第一个参数为appId
        ApiRouteTree routeNode = optTreeNodeCache.getCachedValue(pieces.get(0));
        if(routeNode == null) return null;
        ApiRouteTree apiNode = routeNode.getChildNode(method);
        List<String> params = new ArrayList<>();
        for(int i=1; i<pieces.size(); i++){
            if(apiNode==null) return null;
            ApiRouteTree nextNode = apiNode.getChildNode(pieces.get(i));
            if(nextNode == null) {
                nextNode = apiNode.getChildNode("*");
                params.add(pieces.get(i));
            }
            apiNode = nextNode;
        }
        return apiNode==null ? null:
            new ImmutablePair<>(apiNode.getOptApiId(), params);
    }

    @Override
    public String getPublishedApiId(String topUnit, String url, String method){
        List<String> pieces = parseRouteUrl(url);
        ApiRouteTree routeNode = optTreeNodeCache.getCachedValue(topUnit);
        if(routeNode == null) return null;
        ApiRouteTree apiNode = routeNode.getChildNode(method);
        for(String piece: pieces){
            if(apiNode==null) return null;
            ApiRouteTree nextNode = apiNode.getChildNode(piece);
            if(nextNode == null) {
                nextNode = apiNode.getChildNode("*");
            }
            apiNode = nextNode;
        }
        return apiNode==null?null:apiNode.getOptApiId();
    }
}
