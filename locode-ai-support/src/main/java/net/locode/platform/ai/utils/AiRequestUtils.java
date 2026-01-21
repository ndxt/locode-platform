package net.locode.platform.ai.utils;

import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.cloud.ai.dashscope.spec.DashScopeApiSpec;
import com.alibaba.cloud.ai.dashscope.spec.DashScopeModel;
import net.locode.platform.ai.dto.AiRequestOptions;
import org.springframework.ai.chat.prompt.ChatOptions;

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

        if(options.getTemperature() != null){
            return DashScopeChatOptions.builder()
                    .temperature(options.getTemperature())
                    .build();
        }

        return DashScopeChatOptions.builder()
                .temperature(0.7)
                .build();
    }
}
