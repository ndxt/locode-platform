package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;

public interface OntologyCandidateManager {
    JSONObject list(String applicationId, String moduleId, Integer offset, Integer limit);
    JSONObject get(String applicationId, String moduleId, String candidateId);
    JSONObject save(String applicationId, String moduleId, String candidateId, long baseVersion,
                    String category, JSONObject content, JSONObject evidence);
    JSONObject decide(String applicationId, String moduleId, String candidateId, long baseVersion,
                      String contentHash, String decision, String reason);
}
