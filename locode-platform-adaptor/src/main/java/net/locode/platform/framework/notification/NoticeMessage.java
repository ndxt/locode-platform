package net.locode.platform.framework.notification;

import com.alibaba.fastjson2.JSON;
import lombok.Data;

import java.io.Serial;

@Data
public class NoticeMessage implements java.io.Serializable {

    @Serial
    private static final long serialVersionUID = 1;
    public final static String defaultMsgType = "text";
    /**
     * 消息类别 默认值 "text文本 json数据 html页面  form表单 image图片 file文件 video视频 audio音频等",
     * 客户端可以根据不同的消息类别提供不同的 响应方式 或者 展示方式
      */
    private String contentType;
    /** 消息主题 这不是必须的
     * */
    private String msgSubject;
    /** 消息内容，为一个文本，不同的消息类别 可以有不同的格式
     */
    private String msgContent;
    /**
     * 所属租户
     */
    private String topUnit;
    /**
     * 所属业务id
     */
    private String applicationId;//application id
    /**
     * 业务模块编号
     */
    private String moduleId;
    /**
     * 关联业务中的 方法、功能、模块
     */
    private String optMethod;
    /** 关联对象组件，多个主键用url参数的方式链接
     */
    private String optTag;

    /**
     * 扩展属性
     * 用于不同的消息类别提供不同的 发送消息参数
     */
    private String extraParams;

    public NoticeMessage(){
        this.contentType = defaultMsgType;
    }

    public static NoticeMessage create(){
        return new NoticeMessage();
    }

    /**
     * 消息类别 默认值 description = "C chat, G Group, S System Notice，E error, R 回执 , O online,  F offline,
     * 客户端可以根据不同的消息类别提供不同的 响应方式 或者 展示方式
     */
    public NoticeMessage typeOf(String type){
        this.contentType = type;
        return this;
    }

    public NoticeMessage subject(String subject){
        this.msgSubject = subject;
        return this;
    }

    public NoticeMessage content(String content){
        this.msgContent = content;
        return this;
    }

    public NoticeMessage topUnit(String topUnit){
        this.topUnit = topUnit;
        return this;
    }

    public NoticeMessage application(String applicationId){
        this.applicationId = applicationId;
        return this;
    }

    public NoticeMessage module(String moduleId){
        this.moduleId = moduleId;
        return this;
    }

    public NoticeMessage method(String smethod){
        this.optMethod = smethod;
        return this;
    }

    public NoticeMessage tag(String stag){
        this.optTag = stag;
        return this;
    }

    public NoticeMessage extParams(String params){
        this.extraParams = params;
        return this;
    }

    @Override
    public String toString() {
        return JSON.toJSONString(this);
    }
}
