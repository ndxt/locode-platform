package net.locode.platform.ai.utils;

import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.cloud.ai.dashscope.spec.DashScopeApiSpec;
import com.alibaba.cloud.ai.dashscope.spec.DashScopeModel;
import net.locode.platform.ai.dto.AiRequestOptions;
import org.apache.commons.lang3.StringUtils;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.core.io.ClassPathResource;
import org.springframework.util.StreamUtils;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public abstract class AiRequestUtils {
    public static ChatOptions buildChatOptions(AiRequestOptions options){
        if(options.needSearchWeb()){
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

    public static String cleanTextOutput(String content) {
        if (StringUtils.isBlank(content)) {
            return "";
        }
        String trimmed = content.trim();
        if (trimmed.startsWith("```")) {
            int firstNewline = trimmed.indexOf('\n');
            int lastFence = trimmed.lastIndexOf("```");
            if (firstNewline > -1 && lastFence > firstNewline) {
                trimmed = trimmed.substring(firstNewline + 1, lastFence).trim();
            }
        }
        return trimmed;
    }

    public static String cleanJsonOutput(String content) {
        String trimmed = cleanTextOutput(content);
        if (StringUtils.isBlank(trimmed)) {
            return "";
        }
        int arrStart = trimmed.indexOf('[');
        int arrEnd = trimmed.lastIndexOf(']');
        int objStart = trimmed.indexOf('{');
        int objEnd = trimmed.lastIndexOf('}');
        if (arrStart >= 0 && arrEnd > arrStart && (objStart < 0 || arrStart < objStart)) {
            return trimmed.substring(arrStart, arrEnd + 1).trim();
        }
        if (objStart >= 0 && objEnd > objStart) {
            return trimmed.substring(objStart, objEnd + 1).trim();
        }
        return trimmed;
    }
}
