import { message } from 'ant-design-vue'

const rules = {
    primary: {
        rule: /^[a-zA-Z0-9_-]+$/,
        message: '只能为数字、字母的组合',
    },
    english: {
        rule: /^[a-zA-Z_-]+$/,
        message: '只能为英文字母',
    },
    chinese: {
        rule: /^[\u4E00-\u9FA5]+$/,
        message: '请输入中文',
    },
    loginName: {
        rule: /^[a-zA-Z][^\s@\u4e00-\u9fa5]*$/,
        message: '必须以字母开头且不能有@、空格、中文',
        text: '登录名',
    },
    password: {
        rule: /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[!@#$%^&*()\-_=+\[\]{};:'",.<>?/\\|~]).{8,}$/,
        message: '至少为8位，包含数字、大小写字母、特殊字符',
        text: '密码',
    },
    email: {
        rule: /^\w+([-+.]\w+)*@\w+([-.]\w+)*\.\w+([-.]\w+)*$/,
        message: '请输入正确的邮箱地址',
        text: '邮箱地址',
    },
    phone: {
        rule: /^(13[0-9]|14[5|7]|15[0|1|2|3|5|6|7|8|9]|17[0|1|2|3|5|6|7|8|9]|18[0|1|2|3|5|6|7|8|9])\d{8}$/,
        message: '请输入正确的手机号',
        text: '手机号',
    },
    globe: {
        rule: /^(?:([A-Za-z]+):)?(\/{0,3})([0-9.\-A-Za-z]+)(?::(\d+))?(?:\/([^?#]*))?(?:\?([^#]*))?(?:#(.*))?$/,
        message: '请输入正确的网址',
    },
    card: {
        rule: /^[1-9]\d{5}(18|19|([23]\d))\d{2}((0[1-9])|(10|11|12))(([0-2][1-9])|10|20|30|31)\d{3}[0-9Xx]$/,
        message: '请输入正确的身份证号',
    },
}

export default (type, value, wrong) => {
    if (!rules[type]) {
        message.error('暂无校验规则')
        return Promise.reject()
    }
    if (value) {
        const reg = new RegExp(rules[type].rule)
        return reg.test(value) ? Promise.resolve(true) : Promise.reject(rules[type].message)
    } else {
        return Promise.reject(`${wrong ?? rules[type]?.text ?? '内容'}不能为空`)
    }
}