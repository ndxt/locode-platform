import './style.less'
import { useState, useMemo } from 'react'
import { Descriptions, Tag } from 'antd'
import zustand from '@/zustand'
import { authApi } from '@/api'
import { getCache } from '@/utils'
import { Icons } from '@/components'
import SetInfo from './operation/SetInfo'

export default () => {
    const { userName, loginName, phoneNumber, emailId, userStatus, userDesc } = zustand(state => state.userInfo)
    const userTag = useMemo(() => {
        switch (userStatus) {
            case 'T':
                return { text: '正常', color: 'green' }
            case 'F':
                return { text: '禁用', color: 'red' }
        }
    }, [userStatus])
    const userTitle = (
        <>基本信息
            <div>
                <SetInfo />
                <Icons.LockOutlined className="orange" />
            </div>
        </>
    )
    const userItems = [
        { label: '姓名', children: userName },
        {
            label: '登录名', children: (
                <>
                    {loginName}<Tag color={userTag?.color}>{userTag?.text}</Tag>
                </>
            )
        },
        { label: '手机', children: phoneNumber },
        { label: '邮箱', children: emailId },
        { label: '描述', children: userDesc },
    ]


    return (
        <div className="personal_panel">
            <Descriptions title={userTitle} items={userItems} />
        </div>
    )
}