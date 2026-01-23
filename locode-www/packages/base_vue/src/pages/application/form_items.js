export const setAppItem = ({ uploadOk }) => [
    { key: 'appName', label: '名称', type: 'Input', validate: true },
    { key: 'creator', label: '负责人', type: 'UserSelect', validate: true },
    { key: 'applicationId', label: '指定应用ID', type: 'Input' },
    { key: 'logoFileId', label: 'Logo', type: 'Upload', property: { listType: 'picture-card', applicationId: 'locode', path: 'static', ok: uploadOk } }
]
