import './style.less'
import { useNavigate } from 'react-router-dom'
import { Layout, Dropdown } from 'antd'
import zustand from '@/zustand'
import { Icons } from '@/components'

export default () => {
    const navigate = useNavigate()
    const { setTheme, logout } = zustand.getState()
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
        <Layout.Header className={{ black }}>
            <div style={{ flex: 'auto' }}>Header</div>
            <div className="other">
                <Icons.HomeOutlined onClick={() => navigate('/application')} />
                <Icons.SettingOutlined onClick={() => navigate('/unit')} />
                <Dropdown menu={themeMenus} placement="bottom" styles={{ itemContent: { fontSize: 18 } }}>
                    <Icons.BgColorsOutlined />
                </Dropdown>
                <Icons.LogoutOutlined onClick={logout} />
            </div>
        </Layout.Header>
    )
}