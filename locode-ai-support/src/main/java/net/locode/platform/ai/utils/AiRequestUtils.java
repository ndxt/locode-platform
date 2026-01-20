package net.locode.platform.ai.utils;

import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.cloud.ai.dashscope.spec.DashScopeApiSpec;
import net.locode.platform.ai.dto.AiRequestOptions;
import org.springframework.ai.chat.prompt.ChatOptions;

public abstract class AiRequestUtils {
    public static ChatOptions buildChatOptions(AiRequestOptions options){
        if(options.isUseWebSearch()){
            var searchOptions = DashScopeApiSpec.SearchOptions.builder()
                    .forcedSearch(true)
                    .enableSource(true)
                    .searchStrategy("pro")
                    .enableCitation(true)
                    .citationFormat("[<number>]")
                    .build();
            return  DashScopeChatOptions.builder()
                    .enableSearch(true)
                    .model("qwen-max")
                    .searchOptions(searchOptions)
                    .topP(0.7)
                    .build();
        }

        return DashScopeChatOptions.builder()
                .topP(0.7)
                .build();
    }
}
