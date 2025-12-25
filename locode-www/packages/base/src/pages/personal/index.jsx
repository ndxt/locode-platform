import './style.less'
import { useState, useMemo } from 'react'
import { Divider, Descriptions, Tag, Tabs } from 'antd'
import zustand from '@/zustand'
import { fileApi } from '@/api'
import { getCache } from '@/utils'
import { Icons } from '@/components'
import SetInfo from './operation/setInfo'
import SetPassword from './operation/setPassword'
import SetLoginName from './operation/setLoginName'
import SetPhone from './operation/setPhone'
import SetEmail from './operation/setEmail'

export default () => {
    const { reloadUser } = zustand.getState()
    const userInfo = zustand(state => state.userInfo)
    const userTag = useMemo(() => {
        let text = '失效', color = 'purple'
        switch (userInfo.userStatus) {
            case 'T':
                text = '正常'
                color = 'green'
                break
            case 'F':
                text = '禁用'
                color = 'red'
                break
        }
        return <Tag color={color} >{text}</Tag>
    }, [userInfo.userStatus])
    const userItems = [
        { label: '姓名', children: userInfo.userName },
        { label: '登录名', children: (<>{userInfo.loginName}<SetLoginName ok={reloadUser} /></>) },
        { label: '手机', children: (<>{userInfo?.phoneNumber ?? '暂无'}<SetPhone ok={reloadUser} /></>) },
        { label: '邮箱', children: (<>{userInfo?.emailId ?? '暂无'}<SetEmail ok={reloadUser} /></>) },
        { label: '描述', children: userInfo?.userDesc ?? '暂无' },
    ]
    const orgItems = [
        { key: 1, label: '机构/组织/团队', children: <>1</> },
        { key: 2, label: '待审核租户', children: <>2</> },
        { key: 3, label: '待确认租户', children: <>3</> },
    ]

    return (
        <div className="personal_panel">
            <div className="title">
                <div>基本信息 {userTag}</div>
                <div>
                    <SetInfo ok={reloadUser} />
                    <SetPassword />
                </div>
            </div>
            <Descriptions items={userItems} style={{ marginBottom: 30 }} />
            <Tabs defaultActiveKey="1" items={orgItems} />
        </div>
    )
}