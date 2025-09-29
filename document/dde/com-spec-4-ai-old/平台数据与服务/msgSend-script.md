```javascript
/**
 * 邮件发送操作，用于发送电子邮件
 * @param {string} *sendType - 发送类型，通常为"M"表示邮件
 * @param {array} *recipients - 收件人列表，邮箱地址数组
 * @param {string} *subject - 邮件主题
 * @param {string} *content - 邮件内容
 * @param {array} cc - 抄送人列表
 * @param {array} bcc - 密送人列表
 * @param {array} attachments - 附件列表
 * @param {string} contentType - 内容类型：text、html，默认text
 * @param {string} sender - 发件人邮箱
 * @returns {boolean} 返回邮件发送是否成功
 */
function mail({sendType, recipients, subject, content, cc, bcc, attachments, contentType, sender}) {}
```