import { COMPONENT_CONTRACT_V1_VERSION } from '../../types/contract';
export const excelInContract = {
    componentType: 'Gateway.ExcelIn',
    nodeType: 'excel-in',
    displayNameKey: 'Excel 输入',
    category: 'gateway-file',
    icon: 'FileSpreadsheet',
    color: '#22c55e',
    description: '读取 Excel 文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
        outputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    },
};
export const excelOutContract = {
    componentType: 'Gateway.ExcelOut',
    nodeType: 'excel-out',
    displayNameKey: 'Excel 输出',
    category: 'gateway-file',
    icon: 'FileSpreadsheet',
    color: '#22c55e',
    description: '写入 Excel 文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
        outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    },
};
export const zipContract = {
    componentType: 'Gateway.Zip',
    nodeType: 'zip',
    displayNameKey: '压缩/解压',
    category: 'gateway-file',
    icon: 'FileArchive',
    color: '#64748b',
    description: '压缩或解压文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
    },
};
export const reportContract = {
    componentType: 'Gateway.Report',
    nodeType: 'report',
    displayNameKey: '报表',
    category: 'gateway-file',
    icon: 'FileText',
    color: '#3b82f6',
    description: '生成报表文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
        outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    },
};
export const markShadeContract = {
    componentType: 'Gateway.MarkShade',
    nodeType: 'mark-shade',
    displayNameKey: '标记 shading',
    category: 'gateway-file',
    icon: 'Highlighter',
    color: '#f59e0b',
    description: '标记数据区域',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const qrCodeContract = {
    componentType: 'Gateway.QrCode',
    nodeType: 'qr-code',
    displayNameKey: '二维码',
    category: 'gateway-file',
    icon: 'QrCode',
    color: '#6366f1',
    description: '生成二维码',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'string' }],
        outputs: [{ id: 'image', label: '图片', dataType: 'any' }],
    },
};
export const fileLoadContract = {
    componentType: 'Gateway.FileLoad',
    nodeType: 'file-load',
    displayNameKey: '文件加载',
    category: 'gateway-file',
    icon: 'FileUp',
    color: '#64748b',
    description: '加载文件内容',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
        outputs: [{ id: 'content', label: '内容', dataType: 'any' }],
    },
};
export const fileSaveContract = {
    componentType: 'Gateway.FileSave',
    nodeType: 'file-save',
    displayNameKey: '文件保存',
    category: 'gateway-file',
    icon: 'FileDown',
    color: '#64748b',
    description: '保存文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }, { id: 'content', label: '内容', dataType: 'any' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const fileDeleteContract = {
    componentType: 'Gateway.FileDelete',
    nodeType: 'file-delete',
    displayNameKey: '文件删除',
    category: 'gateway-file',
    icon: 'FileX',
    color: '#ef4444',
    description: '删除文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const fileAuthContract = {
    componentType: 'Gateway.FileAuth',
    nodeType: 'file-auth',
    displayNameKey: '文件鉴权',
    category: 'gateway-file',
    icon: 'FileLock',
    color: '#8b5cf6',
    description: '文件权限鉴权',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }, { id: 'user', label: '用户', dataType: 'object' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const chartImageContract = {
    componentType: 'Gateway.ChartImage',
    nodeType: 'chart-image',
    displayNameKey: '图表图片',
    category: 'gateway-file',
    icon: 'Image',
    color: '#3b82f6',
    description: '生成图表图片',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
        outputs: [{ id: 'image', label: '图片', dataType: 'any' }],
    },
};
export const toPdfContract = {
    componentType: 'Gateway.ToPdf',
    nodeType: 'to-pdf',
    displayNameKey: '转 PDF',
    category: 'gateway-file',
    icon: 'FileText',
    color: '#ef4444',
    description: '转换为 PDF 文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
        outputs: [{ id: 'pdf', label: 'PDF', dataType: 'any' }],
    },
};
export const ftpUploadContract = {
    componentType: 'Gateway.FtpUpload',
    nodeType: 'ftp-upload',
    displayNameKey: 'FTP 上传',
    category: 'gateway-file',
    icon: 'Upload',
    color: '#22c55e',
    description: '上传文件到 FTP',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const ftpDownloadContract = {
    componentType: 'Gateway.FtpDownload',
    nodeType: 'ftp-download',
    displayNameKey: 'FTP 下载',
    category: 'gateway-file',
    icon: 'Download',
    color: '#22c55e',
    description: '从 FTP 下载文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'path', label: '路径', dataType: 'string' }],
        outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    },
};
export const fileCheckContract = {
    componentType: 'Gateway.FileCheck',
    nodeType: 'file-check',
    displayNameKey: '文件检查',
    category: 'gateway-file',
    icon: 'FileCheck',
    color: '#22c55e',
    description: '检查文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const fileMergeContract = {
    componentType: 'Gateway.FileMerge',
    nodeType: 'file-merge',
    displayNameKey: '文件合并',
    category: 'gateway-file',
    icon: 'Combine',
    color: '#3b82f6',
    description: '合并多个文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'files', label: '文件列表', dataType: 'array' }],
        outputs: [{ id: 'file', label: '合并后的文件', dataType: 'any' }],
    },
};
export const csvReadContract = {
    componentType: 'Gateway.CsvRead',
    nodeType: 'csv-read',
    displayNameKey: 'CSV 读取',
    category: 'gateway-file',
    icon: 'FileSpreadsheet',
    color: '#22c55e',
    description: '读取 CSV 文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
        outputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    },
};
export const csvWriteContract = {
    componentType: 'Gateway.CsvWrite',
    nodeType: 'csv-write',
    displayNameKey: 'CSV 写入',
    category: 'gateway-file',
    icon: 'FileSpreadsheet',
    color: '#22c55e',
    description: '写入 CSV 文件',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
        outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    },
};
export const objReadContract = {
    componentType: 'Gateway.ObjRead',
    nodeType: 'obj-read',
    displayNameKey: '对象读取',
    category: 'gateway-file',
    icon: 'Package',
    color: '#3b82f6',
    description: '读取序列化对象',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
        outputs: [{ id: 'object', label: '对象', dataType: 'object' }],
    },
};
export const objWriteContract = {
    componentType: 'Gateway.ObjWrite',
    nodeType: 'obj-write',
    displayNameKey: '对象写入',
    category: 'gateway-file',
    icon: 'Package',
    color: '#3b82f6',
    description: '写入序列化对象',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'object', label: '对象', dataType: 'object' }],
        outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    },
};
export const sqliteOutContract = {
    componentType: 'Gateway.SqliteOut',
    nodeType: 'sqlite-out',
    displayNameKey: 'SQLite 输出',
    category: 'gateway-file',
    icon: 'Database',
    color: '#ef4444',
    description: '输出到 SQLite',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const sqliteInContract = {
    componentType: 'Gateway.SqliteIn',
    nodeType: 'sqlite-in',
    displayNameKey: 'SQLite 输入',
    category: 'gateway-file',
    icon: 'Database',
    color: '#22c55e',
    description: '从 SQLite 读取',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    },
};
// ---------------------------------------------------------------------------
// Workflow Contracts
// ---------------------------------------------------------------------------
