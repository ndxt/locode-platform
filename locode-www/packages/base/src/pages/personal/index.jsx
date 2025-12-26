import './style.less'
import { useState, useMemo, useEffect } from 'react'
import { message, Spin, Empty, Button, Descriptions, Tag, Card, Tooltip, Popconfirm } from 'antd'
import zustand from '@/zustand'
import { userApi, personalApi } from '@/api'
import { getCache } from '@/utils'
import { Icons } from '@/components'
import SetInfo from './operation/setInfo'
import SetPassword from './operation/setPassword'
import SetLoginName from './operation/setLoginName'
import SetPhone from './operation/setPhone'
import SetEmail from './operation/setEmail'
import JoinTenant from './operation/joinTenant'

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
        return <Tag color={color}>{text}</Tag>
    }, [userInfo.userStatus])
    const [orgLoading, setOrgLoading] = useState(false)
    const [activeOrgKey, setActiveOrgKey] = useState('O')
    const [orgList, setOrgList] = useState([])
    const userItems = [
        { label: '姓名', children: userInfo.userName },
        { label: '登录名', children: (<>{userInfo.loginName}<SetLoginName ok={reloadUser} /></>) },
        { label: '手机', children: (<>{userInfo?.phoneNumber ?? '暂无'}<SetPhone ok={reloadUser} /></>) },
        { label: '邮箱', children: (<>{userInfo?.emailId ?? '暂无'}<SetEmail ok={reloadUser} /></>) },
        { label: '描述', children: userInfo?.userDesc ?? '暂无' },
    ]
    const save = async () => {
        await personalApi.setAppSet({
            appId: 'locode',
            userInfo,
        })
    }
    const orgTabs = [
        { key: 'O', label: '机构/组织/团队' },
        { key: 'U', label: '待审核租户' },
        { key: 'T', label: '待确认租户' },
    ]
    const orgTabsStyle = { size: 'small', styles: { item: { padding: '8px 10px' } } }
    const reloadOrg = async (key = activeOrgKey) => {
        setOrgLoading(true)
        if (key === 'O') {
            const { code, data } = await userApi.listTenant()
            code === 0 && setOrgList(data)
        } else if (['U', 'T'].includes(key)) {
            const { code, data } = await personalApi.applyList({
                topUnit: userInfo.topUnit,
                applyType: key,
                // applyState_in: '1,2', // A-申请中，C-已接受，R-已拒绝，D-已撤销
            })
            code === 0 && setOrgList(data)
        }
        setOrgLoading(false)
    }
    const onOrgChange = key => {
        setActiveOrgKey(key)
        reloadOrg(key)
    }
    const orgTabsOperate = (
        <>
            <Button size="small" variant="filled" color="blue" style={{ margin: '0 5px' }} onClick={() => reloadOrg()}>刷新</Button>
            <JoinTenant ok={reloadOrg} />
        </>
    )
    const quitOrg = async topUnit => {
        const { code } = await personalApi.quitTenant({ topUnit })
        if (code === 0) {
            message.success('已退出')
            // if (user.value.userInfo.topUnit === topUnit) {
            //     const user = Object.assign({}, user.value.userInfo)
            //     user.topUnit = ''
            //     user.primaryUnit = ''
            //     user.userRank = ''
            //     await setTenantUser(user)
            // }
            reloadOrg()
        }
    }
    const revokeOrg = async topUnit => {
        const { code } = await personalApi.cancelJoinTenant({ topUnit })
        if (code === 0) {
            message.success('已撤销')
            reloadOrg()
        }
    }
    const replyOrg = async (topUnit, isAccept) => {
        const { code } = await personalApi.replyTenant({ topUnit, isAccept })
        if (code === 0) {
            message.success(isAccept ? '已同意' : '已拒绝')
            reloadOrg()
        }
    }
    const orgOperate = {
        O: [{ tip: '退出', title: '退出租户', icon: <Icons.LogoutOutlined className="red" />, ok: quitOrg }],
        U: [{ tip: '撤销', title: '撤销申请加入', icon: <Icons.RollbackOutlined className="orange" />, ok: revokeOrg }],
        T: [
            { tip: '同意', title: '同意加入租户', icon: <Icons.CheckOutlined className="green" />, ok: topUnit => replyOrg(topUnit, true) },
            { tip: '拒绝', title: '拒绝加入租户', icon: <Icons.CloseOutlined className="red" />, ok: topUnit => replyOrg(topUnit, false) },
        ],
    }

    useEffect(() => {
        reloadOrg()
    }, [])

    return (
        <div className="personal_panel">
            <div className="title">
                <div>基本信息 {userTag}</div>
                <div>
                    <SetInfo ok={reloadUser} />
                    <SetPassword />
                    <Button size="small" variant="filled" color="default" onClick={save}>保存</Button>
                </div>
            </div>
            <Descriptions items={userItems} style={{ marginBottom: 30 }} />
            <Card
                tabList={orgTabs}
                tabProps={orgTabsStyle}
                tabBarExtraContent={orgTabsOperate}
                activeTabKey={activeOrgKey}
                onTabChange={onOrgChange}
            >
                {orgLoading
                    ? <div style={{ textAlign: 'center' }}><Spin /></div>
                    : orgList.length
                        ? orgList.map((v, i) => (
                            <Card.Grid key={i}>
                                <b>{v.tenantName}</b>
                                <div className="desc">{v.tenantDesc}</div>
                                <div className="operate">
                                    {orgOperate[activeOrgKey]?.map((m, k) => (
                                        <Popconfirm key={k} title={`${m.title}（${v.tenantName}）?`} onConfirm={() => m.ok(v.topUnit)}>
                                            <Tooltip title={m.tip} placement="bottom">{m.icon}</Tooltip>
                                        </Popconfirm>
                                    ))}
                                </div>
                            </Card.Grid>
                        ))
                        : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
                }
            </Card>
        </div >
    )
}