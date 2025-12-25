package net.locode.platform.dde.utils;

import lombok.Getter;
import lombok.Setter;

import java.util.HashMap;
import java.util.Map;

public class ApiRouteTree {
    @Getter @Setter
    private String optApiId;
    private Map<String, ApiRouteTree> childList;

    public ApiRouteTree(){
        optApiId = null;
        childList = null;
    }

    public ApiRouteTree getChildNode(String urlPiece){
        if(childList == null) return null;
        return childList.get(urlPiece);
    }

    public ApiRouteTree fetchChildNode(String urlPiece){
        if(childList == null){
            childList = new HashMap<>();
        }
        return childList.computeIfAbsent(urlPiece, k -> new ApiRouteTree());
    }


}
