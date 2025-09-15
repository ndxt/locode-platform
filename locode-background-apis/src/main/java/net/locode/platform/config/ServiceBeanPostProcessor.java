package net.locode.platform.config;

import com.centit.support.json.JSONOpt;
import net.locode.platform.framework.dicitionary.ConstValueRepo;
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


    @Override
    public void onApplicationEvent(@SuppressWarnings("NullableProblems") ContextRefreshedEvent event) {
        JSONOpt.fastjsonGlobalConfig();
        ConstValueRepo.createRepo();
    }
}
