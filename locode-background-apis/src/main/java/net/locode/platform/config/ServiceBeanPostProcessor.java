package net.locode.platform.config;

import com.centit.support.json.JSONOpt;
import com.codefans.training.dictionary.ConstValueRepo;
import com.codefans.training.dictionary.DictionaryCache;
import com.codefans.training.sandbox.SandboxRun;
import com.codefans.training.service.UserInfoManager;
import com.codefans.training.utils.OsFileStoreUtils;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationListener;
import org.springframework.context.event.ContextRefreshedEvent;
import org.springframework.stereotype.Component;

/**
 * Created by codefan on 17-7-6.
 */
@Component
public class ServiceBeanPostProcessor implements ApplicationListener<ContextRefreshedEvent>
{
    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private UserInfoManager userInfoManager;

    @Override
    public void onApplicationEvent(@SuppressWarnings("NullableProblems") ContextRefreshedEvent event)
    {
        JSONOpt.fastjsonGlobalConfig();
        ConstValueRepo.createRepo();
        DictionaryCache.setUserInfoManager(userInfoManager);
        OsFileStoreUtils.setFileStoreRoot(applicationProperties.getApp().getHome(),
                false);
        if(StringUtils.isNotBlank(applicationProperties.getApp().getOjServerUrl()))
            SandboxRun.setSandboxBaseUrl(applicationProperties.getApp().getOjServerUrl());
        if(StringUtils.isNotBlank(applicationProperties.getApp().getOjCompiler()))
            SandboxRun.setCompileCmd(applicationProperties.getApp().getOjCompiler());
    }

}
