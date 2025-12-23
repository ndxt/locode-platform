import './style.less'
import { useNavigate } from 'react-router-dom'
import { Layout, Tooltip, Dropdown, Avatar } from 'antd'
import { getRoute } from '@/router'
import zustand from '@/zustand'
import { fileApi } from '@/api'
import { Icons } from '@/components'

export default () => {
    const navigate = useNavigate()
    const { handle } = getRoute()
    const { setTheme, logout } = zustand.getState()
    const { userName, avatarImage } = zustand(state => state.userInfo)
    const { black, small } = zustand(state => state.theme)
    const themeMenus = {
        items: [
            { key: 'black', label: black ? <Icons.SunOutlined /> : <Icons.MoonOutlined /> },
            { key: 'small', label: small ? <Icons.ZoomInOutlined /> : <Icons.ZoomOutOutlined /> },
        ],
        onClick: ({ key }) => {
            switch (key) {
                case 'black':
                    setTheme({ black: !black, small })
                    break
                case 'small':
                    setTheme({ small: !small, black })
                    break
            }
        },
    }

    return (
        <Layout.Header>
            <div style={{ flex: 'auto' }}>{handle?.title ?? '开发平台'}</div>
            <div className="other">
                <Tooltip title="应用">
                    <Icons.HomeOutlined onClick={() => navigate('/application')} />
                </Tooltip>
                <Tooltip title="系统">
                    <Icons.SettingOutlined onClick={() => navigate('/unit')} />
                </Tooltip>
                <Tooltip title="个人设置">
                    <span onClick={() => navigate('/personal')} style={{ cursor: 'pointer' }} >
                        <span style={{ marginRight: 5 }}>{userName}</span>
                        {avatarImage
                            ? <Avatar src={fileApi.preview(avatarImage)} />
                            : <Icons.UserOutlined onClick={() => navigate('/personal')} />}
                    </span>
                </Tooltip>
                <Dropdown menu={themeMenus} placement="bottom" styles={{ itemContent: { fontSize: 18 } }}>
                    <Icons.BgColorsOutlined />
                </Dropdown>
                <Tooltip title="退出">
                    <Icons.LogoutOutlined onClick={logout} />
                </Tooltip>
            </div>
        </Layout.Header>
    )
}