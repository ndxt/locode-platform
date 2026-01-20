package net.locode.platform.ai.dto;

import lombok.Data;

/**
 * 模块生成请求参数
 */
@Data
public abstract class AiRequestOptions {

   boolean useWebSearch = false;

}
