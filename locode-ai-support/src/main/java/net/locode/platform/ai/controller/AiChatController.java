package net.locode.platform.ai.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.ai.dto.ChatRequest;
import net.locode.platform.ai.dto.WorkflowGenerateRequest;
import net.locode.platform.ai.service.AiChatManager;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import reactor.core.Disposable;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * AI聊天控制器
 * 提供AI聊天接口
 */
@Controller
@RequestMapping("/ai/chat")
@Tag(name = "AI聊天服务", description = "提供AI聊天和上下文管理功能")
public class AiChatController extends BaseController {

    @Autowired
    private AiChatManager aiChatManager;

    // 用于存储活跃的 SSE 连接和对应的订阅
    private final Map<String, Disposable> activeStreams = new ConcurrentHashMap<>();

    /**
     * 发送聊天消息
     *
     * @param request 聊天请求参数
     * @return AI的回复内容
     */
    @PostMapping("/send")
    @WrapUpResponseBody
    @Operation(summary = "发送聊天消息", description = "发送消息给AI并获取回复，支持上下文记忆")
    public String chat(@RequestBody ChatRequest request) {
        return aiChatManager.chat(request);
    }

    /**
     * 清除聊天历史
     *
     * @param conversationId 会话ID
     */
    @DeleteMapping("/history/{conversationId}")
    @WrapUpResponseBody
    @Operation(summary = "清除聊天历史", description = "清除指定会话的所有聊天记录")
    public void clearHistory(
            @Parameter(description = "会话ID", required = true)
            @PathVariable String conversationId) {
        aiChatManager.clearChatHistory(conversationId);
    }

    /**
     * 流式聊天接口
     *
     * @param request 聊天请求参数
     * @return SseEmitter 流式响应对象
     */
    @PostMapping(value = "/sse-send", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "流式聊天", description = "以流式方式发送消息给AI并实时获取回复")
    public SseEmitter streamChat(@RequestBody ChatRequest request) {
        // 创建 SseEmitter，超时时间30分钟
        SseEmitter emitter = new SseEmitter(1800000L);

        // 生成唯一的流ID
        String streamId = request.getConversationId() + "_" + System.currentTimeMillis();

        // 设置完成回调
        emitter.onCompletion(() -> {
            Disposable disposable = activeStreams.remove(streamId);
            if (disposable != null && !disposable.isDisposed()) {
                disposable.dispose();
            }
            logger.debug("Stream completed: {}", streamId);
        });

        // 设置超时回调
        emitter.onTimeout(() -> {
            Disposable disposable = activeStreams.remove(streamId);
            if (disposable != null && !disposable.isDisposed()) {
                disposable.dispose();
            }
            logger.warn("Stream timeout: {}", streamId);
            emitter.complete();
        });

        // 设置错误回调
        emitter.onError(throwable -> {
            Disposable disposable = activeStreams.remove(streamId);
            if (disposable != null && !disposable.isDisposed()) {
                disposable.dispose();
            }
            logger.error("Stream error: {}", streamId, throwable);
        });

        try {
            // 发送开始事件
            emitter.send(SseEmitter.event()
                    .name("start")
                    .data("开始生成回复..."));

            // 调用流式聊天服务
            Disposable disposable = aiChatManager.streamChat(
                request,
                // onNext: 每次接收到新内容
                chunk -> {
                    try {
                        emitter.send(SseEmitter.event()
                                .name("message")
                                .data(chunk));
                    } catch (IOException e) {
                        logger.error("Failed to send chunk", e);
                        emitter.completeWithError(e);
                    }
                },
                // onComplete: 完成时
                () -> {
                    try {
                        emitter.send(SseEmitter.event()
                                .name("done")
                                .data("[DONE]"));
                        emitter.complete();
                    } catch (IOException e) {
                        logger.error("Failed to send completion", e);
                        emitter.completeWithError(e);
                    }
                },
                // onError: 错误时
                error -> {
                    logger.error("Stream chat error", error);
                    try {
                        emitter.send(SseEmitter.event()
                                .name("error")
                                .data("生成回复时发生错误: " + error.getMessage()));
                    } catch (IOException e) {
                        logger.error("Failed to send error", e);
                    }
                    emitter.completeWithError(error);
                }
            );

            // 保存订阅，用于客户端中断时取消
            activeStreams.put(streamId, disposable);

        } catch (Exception e) {
            logger.error("Failed to start stream", e);
            emitter.completeWithError(e);
        }

        return emitter;
    }

    /**
     * 生成工作流描述JSON
     *
     * @param request 工作流生成请求
     * @return 工作流JSON对象
     */
    @PostMapping("/gen-flow")
    @WrapUpResponseBody
    @Operation(summary = "生成工作流描述", description = "根据流程文字描述生成符合规范的工作流JSON")
    public Object generateWorkflow(@RequestBody WorkflowGenerateRequest request) {
        return aiChatManager.generateWorkflow(request);
    }
}
