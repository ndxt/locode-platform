package net.locode.platform.framework.controller;

import org.springframework.beans.propertyeditors.PropertiesEditor;
import org.springframework.util.StringUtils;
import org.springframework.web.util.HtmlUtils;
/**
 * 调用htmlEscape 转换属性中的  &lt;&gt;" ;' 等等html 标签 防止XSS攻击
 * @author codefan
 *
 */
public class StringPropertiesEditor extends PropertiesEditor {
    
    @Override
    public void setAsText(String text) throws IllegalArgumentException {
        if(trimWhite) {
            String noSpaceText = text!=null?text.trim():"";//StringUtils.trimAllWhitespace(text);
            setValue(StringUtils.hasText(noSpaceText) ? 
                    HtmlUtils.htmlEscape(noSpaceText) : noSpaceText);
        }else
            setValue(StringUtils.hasText(text) ? HtmlUtils.htmlEscape(text) : text);
    }

    @Override
    public String getAsText() {
        Object obj = getValue();
        if(obj==null)
            return null;
        return obj.toString();
    }

    private final boolean trimWhite;


    public StringPropertiesEditor(boolean trimWhite) {
        this.trimWhite = trimWhite;
    }

    public StringPropertiesEditor() {
         this.trimWhite = false;
    }
}
