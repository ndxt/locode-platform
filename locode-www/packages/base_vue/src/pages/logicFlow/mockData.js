// Mock 模块列表
export const mockModules = [
    { moduleId: 'mod_hr', moduleName: 'HR人事模块', moduleDesc: '员工、部门、考勤等人事管理' },
    { moduleId: 'mod_order', moduleName: '订单模块', moduleDesc: '订单、商品、分类等电商管理' },
    { moduleId: 'mod_project', moduleName: '项目管理模块', moduleDesc: '项目、任务、成员等项目管理' },
]

// Mock 项目表列表（所有模块共享的表池）
export const mockTables = [
    {
        tableName: 'T_EMPLOYEE', tableLabelName: '员工信息表', tableTag: 'circle_1',
        metadataJson: {
            columns: [
                { columnName: 'emp_id', fieldLabelName: '员工ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                { columnName: 'emp_name', fieldLabelName: '姓名', fieldType: 'string', maxLength: 50 },
                { columnName: 'gender', fieldLabelName: '性别', fieldType: 'string', maxLength: 2 },
                { columnName: 'dept_id', fieldLabelName: '部门ID', fieldType: 'string', maxLength: 32 },
                { columnName: 'position_id', fieldLabelName: '职位ID', fieldType: 'string', maxLength: 32 },
                { columnName: 'hire_date', fieldLabelName: '入职日期', fieldType: 'date' },
                { columnName: 'status', fieldLabelName: '在职状态', fieldType: 'string', maxLength: 2 },
            ],
        },
    },
    {
        tableName: 'T_DEPARTMENT', tableLabelName: '部门表', tableTag: 'flag_2',
        metadataJson: {
            columns: [
                { columnName: 'dept_id', fieldLabelName: '部门ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                { columnName: 'dept_name', fieldLabelName: '部门名称', fieldType: 'string', maxLength: 100 },
                { columnName: 'parent_id', fieldLabelName: '上级部门ID', fieldType: 'string', maxLength: 32 },
                { columnName: 'manager_id', fieldLabelName: '部门负责人', fieldType: 'string', maxLength: 32 },
            ],
        },
    },
    {
        tableName: 'T_POSITION', tableLabelName: '职位表', tableTag: 'star_3',
        metadataJson: {
            columns: [
                { columnName: 'position_id', fieldLabelName: '职位ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                { columnName: 'position_name', fieldLabelName: '职位名称', fieldType: 'string', maxLength: 64 },
                { columnName: 'position_level', fieldLabelName: '职级', fieldType: 'integer', maxLength: 10 },
            ],
        },
    },
    {
        tableName: 'T_ORDER_INFO', tableLabelName: '订单信息表', tableTag: 'circle_4',
        metadataJson: {
            columns: [
                { columnName: 'order_id', fieldLabelName: '订单ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                { columnName: 'order_no', fieldLabelName: '订单编号', fieldType: 'string', maxLength: 32 },
                { columnName: 'user_id', fieldLabelName: '用户ID', fieldType: 'string', maxLength: 32 },
                { columnName: 'total_amount', fieldLabelName: '总金额', fieldType: 'double', maxLength: 16, scale: 2 },
                { columnName: 'status', fieldLabelName: '订单状态', fieldType: 'string', maxLength: 2 },
            ],
        },
    },
    {
        tableName: 'T_PRODUCT_INFO', tableLabelName: '商品信息表', tableTag: 'star_1',
        metadataJson: {
            columns: [
                { columnName: 'product_id', fieldLabelName: '商品ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                { columnName: 'product_name', fieldLabelName: '商品名称', fieldType: 'string', maxLength: 200 },
                { columnName: 'category_id', fieldLabelName: '分类ID', fieldType: 'string', maxLength: 32 },
                { columnName: 'price', fieldLabelName: '价格', fieldType: 'double', maxLength: 12, scale: 2 },
                { columnName: 'stock', fieldLabelName: '库存', fieldType: 'integer', maxLength: 10 },
            ],
        },
    },
    {
        tableName: 'T_PROJECT', tableLabelName: '项目表', tableTag: 'flag_1',
        metadataJson: {
            columns: [
                { columnName: 'project_id', fieldLabelName: '项目ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                { columnName: 'project_name', fieldLabelName: '项目名称', fieldType: 'string', maxLength: 200 },
                { columnName: 'dept_id', fieldLabelName: '所属部门', fieldType: 'string', maxLength: 32 },
                { columnName: 'manager_id', fieldLabelName: '项目经理', fieldType: 'string', maxLength: 32 },
                { columnName: 'status', fieldLabelName: '项目状态', fieldType: 'string', maxLength: 2 },
            ],
        },
    },
    {
        tableName: 'T_TASK', tableLabelName: '任务表', tableTag: 'circle_2',
        metadataJson: {
            columns: [
                { columnName: 'task_id', fieldLabelName: '任务ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                { columnName: 'task_name', fieldLabelName: '任务名称', fieldType: 'string', maxLength: 200 },
                { columnName: 'project_id', fieldLabelName: '项目ID', fieldType: 'string', maxLength: 32 },
                { columnName: 'assignee_id', fieldLabelName: '负责人ID', fieldType: 'string', maxLength: 32 },
                { columnName: 'status', fieldLabelName: '状态', fieldType: 'string', maxLength: 2 },
            ],
        },
    },
]
