import { useRef, useState, useEffect } from 'react'
import { Dropdown, Switch } from 'antd'
import zustand from '@/zustand'
import { getCache, setCache } from '@/utils'
import { Icons } from '@/components'

export default () => {
    const { setTheme } = zustand.getState()
    const [open, setOpen] = useState(false)
    const data = useRef({
        black: false,
        small: false,
    })
    const onOpenChange = (nextOpen, info) => {
        if (info.source === 'trigger' || nextOpen) {
            setOpen(nextOpen)
        }
    }
    const change = (type, value) => {
        data.current[type] = value
        setTheme(data.current)
        setCache('theme_lc', data.current)
    }
    const items = [
        { label: <Switch checked={data.current.black} checkedChildren="深色" unCheckedChildren="深色" onChange={v => change('black', v)} /> },
        { label: <Switch checked={data.current.small} checkedChildren="紧凑" unCheckedChildren="紧凑" onChange={v => change('small', v)} /> },
    ]

    useEffect(() => {
        const t = getCache('theme_lc')
        if (t) {
            data.current = t
            setTheme(t)
        }
    }, [])

    return (
        <Dropdown open={open} menu={{ items }} onOpenChange={onOpenChange}>
            <Icons.BgColorsOutlined style={{ color: data.current.black && '#fff', fontSize: 20, position: 'absolute', top: 15, right: 20 }} />
        </Dropdown>
    )
}