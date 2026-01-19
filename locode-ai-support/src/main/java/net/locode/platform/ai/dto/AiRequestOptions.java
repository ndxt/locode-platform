package net.locode.platform.ai.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.util.ArrayList;
import java.util.List;

/**
 * 模块生成请求参数
 */
@Data
public abstract class AiRequestOptions {

    @Schema(description = "模型插件", example = "模型使用的插件列表")
    List<String> plugins;

    public void addPlugin(String plugin){
        if(plugins == null){
            plugins = new ArrayList<>(8);
        }
        plugins.add(plugin);
    }
}
