package net.locode.platform.ai.utils;

import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.cloud.ai.dashscope.spec.DashScopeApiSpec;
import com.alibaba.cloud.ai.dashscope.spec.DashScopeModel;
import net.locode.platform.ai.dto.AiRequestOptions;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.core.io.ClassPathResource;
import org.springframework.util.StreamUtils;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public abstract class AiRequestUtils {
    public static ChatOptions buildChatOptions(AiRequestOptions options){
        if(options.getUseWebSearch() != null && options.getUseWebSearch() ){
            var searchOptions = DashScopeApiSpec.SearchOptions.builder()
                    .forcedSearch(true)
                    .enableSource(true)
                    .searchStrategy("pro")
                    .enableCitation(true)
                    .citationFormat("[<number>]")
                    .build();
            DashScopeChatOptions.DashScopeChatOptionsBuilder builder =  DashScopeChatOptions.builder()
                    .enableSearch(true)
                    .model(DashScopeModel.ChatModel.QWEN3_MAX.value)
                    .searchOptions(searchOptions);
            if(options.getTemperature() != null){
                builder.temperature(options.getTemperature());
            }
            return builder.build();
        }

        double temperature = options.getTemperature()==null?0.7:options.getTemperature();
        return DashScopeChatOptions.builder()
                .model(DashScopeModel.ChatModel.QWEN3_MAX.value)
                .temperature(temperature)
                .build();
    }

    public static String readPromptFromResource(String path) {
        ClassPathResource resource = new ClassPathResource(path);
        try (InputStream inputStream = resource.getInputStream()) {
            return StreamUtils.copyToString(inputStream, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("无法加载资源: " + path, e);
        }
    }
}
