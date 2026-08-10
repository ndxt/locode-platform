package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;

public class WorkspaceSyncConflictException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    private final JSONObject conflict;

    public WorkspaceSyncConflictException(String message, JSONObject conflict) {
        super(message);
        this.conflict = conflict;
    }

    public JSONObject getConflict() {
        return conflict;
    }
}
