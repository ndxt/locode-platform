package net.locode.platform.application.service;



public interface GitLabManager {

    public String createCommit(String gitConfig,String filePath,String commitMessage) throws Exception;

}
