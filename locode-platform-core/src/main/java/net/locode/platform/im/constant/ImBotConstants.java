package net.locode.platform.im.constant;

/**
 * IM 智能助手（AI 机器人）相关常量
 */
public final class ImBotConstants {

    private ImBotConstants() {
    }

    /**
     * 机器人账号 userCode，需在 F_USER_INFO 中预置（USER_TYPE='S' 系统内置）
     */
    public static final String BOT_USER_CODE = "__im_bot__";

    /**
     * 机器人显示名称
     */
    public static final String BOT_DISPLAY_NAME = "AI 助手";

    /**
     * 一次性生成表单的消息内容类型（对应 ImMessage.contentType）
     */
    public static final String CONTENT_TYPE_GEN_PAGE = "genPage";

    /**
     * genPage 消息的 content 中存放 pageId 的约定：
     * 机器人发送 genPage 消息时，content 直接为 OneTimePage 的 pageId
     */
    public static final String GENPAGE_CONTENT_IS_PAGE_ID = "genPage 消息 content 约定为 OneTimePage.pageId";
}
