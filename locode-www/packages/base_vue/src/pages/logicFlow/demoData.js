// 演示用大数据量示例（HR + 项目管理系统）
export const largeGraphData = {
    nodes: [
        {
            id: 'n_employee', type: 'T-node', x: 100, y: 300,
            properties: {
                tableName: 'T_EMPLOYEE', tableLabelName: '员工信息表', tableTag: 'circle_1',
                metadataJson: {
                    columns: [
                        { columnName: 'emp_id', fieldLabelName: '员工ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'emp_name', fieldLabelName: '姓名', fieldType: 'string', maxLength: 50 },
                        { columnName: 'gender', fieldLabelName: '性别', fieldType: 'string', maxLength: 2 },
                        { columnName: 'birth_date', fieldLabelName: '出生日期', fieldType: 'date' },
                        { columnName: 'phone', fieldLabelName: '手机号', fieldType: 'string', maxLength: 20 },
                        { columnName: 'email', fieldLabelName: '邮箱', fieldType: 'string', maxLength: 128 },
                        { columnName: 'dept_id', fieldLabelName: '部门ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'position_id', fieldLabelName: '职位ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'manager_id', fieldLabelName: '上级主管ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'hire_date', fieldLabelName: '入职日期', fieldType: 'date' },
                        { columnName: 'status', fieldLabelName: '在职状态', fieldType: 'string', maxLength: 2 },
                    ]
                }
            }
        },
        {
            id: 'n_department', type: 'T-node', x: 500, y: 100,
            properties: {
                tableName: 'T_DEPARTMENT', tableLabelName: '部门表', tableTag: 'flag_2',
                metadataJson: {
                    columns: [
                        { columnName: 'dept_id', fieldLabelName: '部门ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'dept_name', fieldLabelName: '部门名称', fieldType: 'string', maxLength: 100 },
                        { columnName: 'parent_id', fieldLabelName: '上级部门ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'dept_level', fieldLabelName: '层级', fieldType: 'integer', maxLength: 10 },
                        { columnName: 'manager_id', fieldLabelName: '部门负责人', fieldType: 'string', maxLength: 32 },
                        { columnName: 'create_time', fieldLabelName: '创建时间', fieldType: 'datetime' },
                    ]
                }
            }
        },
        {
            id: 'n_position', type: 'T-node', x: 500, y: 500,
            properties: {
                tableName: 'T_POSITION', tableLabelName: '职位表', tableTag: 'star_3',
                metadataJson: {
                    columns: [
                        { columnName: 'position_id', fieldLabelName: '职位ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'position_name', fieldLabelName: '职位名称', fieldType: 'string', maxLength: 64 },
                        { columnName: 'position_level', fieldLabelName: '职级', fieldType: 'integer', maxLength: 10 },
                        { columnName: 'salary_min', fieldLabelName: '薪资下限', fieldType: 'double', maxLength: 12, scale: 2 },
                        { columnName: 'salary_max', fieldLabelName: '薪资上限', fieldType: 'double', maxLength: 12, scale: 2 },
                    ]
                }
            }
        },
        {
            id: 'n_salary', type: 'T-node', x: 100, y: 650,
            properties: {
                tableName: 'T_SALARY_RECORD', tableLabelName: '薪资记录表', tableTag: 'circle_4',
                metadataJson: {
                    columns: [
                        { columnName: 'salary_id', fieldLabelName: '记录ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'emp_id', fieldLabelName: '员工ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'base_salary', fieldLabelName: '基本工资', fieldType: 'double', maxLength: 12, scale: 2 },
                        { columnName: 'bonus', fieldLabelName: '奖金', fieldType: 'double', maxLength: 12, scale: 2 },
                        { columnName: 'deduction', fieldLabelName: '扣款', fieldType: 'double', maxLength: 12, scale: 2 },
                        { columnName: 'net_salary', fieldLabelName: '实发工资', fieldType: 'double', maxLength: 12, scale: 2 },
                        { columnName: 'pay_month', fieldLabelName: '发薪月份', fieldType: 'string', maxLength: 7 },
                        { columnName: 'pay_date', fieldLabelName: '发薪日期', fieldType: 'date' },
                    ]
                }
            }
        },
        {
            id: 'n_attendance', type: 'T-node', x: 500, y: 800,
            properties: {
                tableName: 'T_ATTENDANCE', tableLabelName: '考勤记录表', tableTag: 'flag_5',
                metadataJson: {
                    columns: [
                        { columnName: 'attend_id', fieldLabelName: '考勤ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'emp_id', fieldLabelName: '员工ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'attend_date', fieldLabelName: '考勤日期', fieldType: 'date' },
                        { columnName: 'check_in', fieldLabelName: '签到时间', fieldType: 'datetime' },
                        { columnName: 'check_out', fieldLabelName: '签退时间', fieldType: 'datetime' },
                        { columnName: 'status', fieldLabelName: '状态', fieldType: 'string', maxLength: 2 },
                        { columnName: 'remark', fieldLabelName: '备注', fieldType: 'string', maxLength: 256 },
                    ]
                }
            }
        },
        {
            id: 'n_project', type: 'T-node', x: 950, y: 100,
            properties: {
                tableName: 'T_PROJECT', tableLabelName: '项目表', tableTag: 'star_1',
                metadataJson: {
                    columns: [
                        { columnName: 'project_id', fieldLabelName: '项目ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'project_name', fieldLabelName: '项目名称', fieldType: 'string', maxLength: 200 },
                        { columnName: 'project_code', fieldLabelName: '项目编号', fieldType: 'string', maxLength: 32 },
                        { columnName: 'dept_id', fieldLabelName: '所属部门', fieldType: 'string', maxLength: 32 },
                        { columnName: 'manager_id', fieldLabelName: '项目经理', fieldType: 'string', maxLength: 32 },
                        { columnName: 'start_date', fieldLabelName: '开始日期', fieldType: 'date' },
                        { columnName: 'end_date', fieldLabelName: '结束日期', fieldType: 'date' },
                        { columnName: 'budget', fieldLabelName: '预算', fieldType: 'double', maxLength: 14, scale: 2 },
                        { columnName: 'status', fieldLabelName: '项目状态', fieldType: 'string', maxLength: 2 },
                    ]
                }
            }
        },
        {
            id: 'n_proj_member', type: 'T-node', x: 950, y: 400,
            properties: {
                tableName: 'T_PROJECT_MEMBER', tableLabelName: '项目成员表', tableTag: 'flag_1',
                metadataJson: {
                    columns: [
                        { columnName: 'member_id', fieldLabelName: '成员ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'project_id', fieldLabelName: '项目ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'emp_id', fieldLabelName: '员工ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'role_type', fieldLabelName: '角色类型', fieldType: 'string', maxLength: 20 },
                        { columnName: 'join_date', fieldLabelName: '加入日期', fieldType: 'date' },
                    ]
                }
            }
        },
        {
            id: 'n_task', type: 'T-node', x: 1400, y: 250,
            properties: {
                tableName: 'T_TASK', tableLabelName: '任务表', tableTag: 'circle_2',
                metadataJson: {
                    columns: [
                        { columnName: 'task_id', fieldLabelName: '任务ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'task_name', fieldLabelName: '任务名称', fieldType: 'string', maxLength: 200 },
                        { columnName: 'project_id', fieldLabelName: '项目ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'assignee_id', fieldLabelName: '负责人ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'parent_task_id', fieldLabelName: '父任务ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'priority', fieldLabelName: '优先级', fieldType: 'integer', maxLength: 10 },
                        { columnName: 'start_date', fieldLabelName: '开始日期', fieldType: 'date' },
                        { columnName: 'due_date', fieldLabelName: '截止日期', fieldType: 'date' },
                        { columnName: 'progress', fieldLabelName: '进度', fieldType: 'integer', maxLength: 3 },
                        { columnName: 'status', fieldLabelName: '状态', fieldType: 'string', maxLength: 2 },
                    ]
                }
            }
        },
        {
            id: 'n_task_log', type: 'T-node', x: 1400, y: 600,
            properties: {
                tableName: 'T_TASK_LOG', tableLabelName: '任务日志表', tableTag: 'flag_3',
                metadataJson: {
                    columns: [
                        { columnName: 'log_id', fieldLabelName: '日志ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'task_id', fieldLabelName: '任务ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'operator_id', fieldLabelName: '操作人ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'action', fieldLabelName: '操作类型', fieldType: 'string', maxLength: 20 },
                        { columnName: 'content', fieldLabelName: '日志内容', fieldType: 'text', maxLength: 2000 },
                        { columnName: 'create_time', fieldLabelName: '操作时间', fieldType: 'datetime' },
                    ]
                }
            }
        },
        {
            id: 'n_leave', type: 'T-node', x: 100, y: 1000,
            properties: {
                tableName: 'T_LEAVE_REQUEST', tableLabelName: '请假申请表', tableTag: 'star_2',
                metadataJson: {
                    columns: [
                        { columnName: 'leave_id', fieldLabelName: '请假ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'emp_id', fieldLabelName: '员工ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'leave_type', fieldLabelName: '请假类型', fieldType: 'string', maxLength: 10 },
                        { columnName: 'start_time', fieldLabelName: '开始时间', fieldType: 'datetime' },
                        { columnName: 'end_time', fieldLabelName: '结束时间', fieldType: 'datetime' },
                        { columnName: 'days', fieldLabelName: '天数', fieldType: 'float', maxLength: 6, scale: 1 },
                        { columnName: 'reason', fieldLabelName: '事由', fieldType: 'string', maxLength: 500 },
                        { columnName: 'approver_id', fieldLabelName: '审批人ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'status', fieldLabelName: '审批状态', fieldType: 'string', maxLength: 2 },
                    ]
                }
            }
        },
        {
            id: 'n_contract', type: 'T-node', x: 500, y: 1100,
            properties: {
                tableName: 'T_CONTRACT', tableLabelName: '合同表', tableTag: 'circle_3',
                metadataJson: {
                    columns: [
                        { columnName: 'contract_id', fieldLabelName: '合同ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'emp_id', fieldLabelName: '员工ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'contract_no', fieldLabelName: '合同编号', fieldType: 'string', maxLength: 32 },
                        { columnName: 'contract_type', fieldLabelName: '合同类型', fieldType: 'string', maxLength: 10 },
                        { columnName: 'start_date', fieldLabelName: '生效日期', fieldType: 'date' },
                        { columnName: 'end_date', fieldLabelName: '到期日期', fieldType: 'date' },
                        { columnName: 'sign_date', fieldLabelName: '签订日期', fieldType: 'date' },
                        { columnName: 'status', fieldLabelName: '状态', fieldType: 'string', maxLength: 2 },
                    ]
                }
            }
        },
        {
            id: 'n_training', type: 'T-node', x: 950, y: 750,
            properties: {
                tableName: 'T_TRAINING', tableLabelName: '培训记录表', tableTag: 'flag_4',
                metadataJson: {
                    columns: [
                        { columnName: 'training_id', fieldLabelName: '培训ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'training_name', fieldLabelName: '培训名称', fieldType: 'string', maxLength: 200 },
                        { columnName: 'emp_id', fieldLabelName: '员工ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'project_id', fieldLabelName: '关联项目', fieldType: 'string', maxLength: 32 },
                        { columnName: 'trainer', fieldLabelName: '讲师', fieldType: 'string', maxLength: 50 },
                        { columnName: 'train_date', fieldLabelName: '培训日期', fieldType: 'date' },
                        { columnName: 'score', fieldLabelName: '考核成绩', fieldType: 'float', maxLength: 6, scale: 1 },
                        { columnName: 'status', fieldLabelName: '状态', fieldType: 'string', maxLength: 2 },
                    ]
                }
            }
        },
    ],
    edges: [
        {
            id: 'e_emp_dept', type: 'edge', sourceNodeId: 'n_employee', targetNodeId: 'n_department',
            properties: { relationsName: '员工所属部门', referenceColumns: [{ parentColumn: 'dept_id', childColumn: 'dept_id' }] }
        },
        {
            id: 'e_emp_pos', type: 'edge', sourceNodeId: 'n_employee', targetNodeId: 'n_position',
            properties: { relationsName: '员工担任职位', referenceColumns: [{ parentColumn: 'position_id', childColumn: 'position_id' }] }
        },
        {
            id: 'e_salary_emp', type: 'edge', sourceNodeId: 'n_salary', targetNodeId: 'n_employee',
            properties: { relationsName: '薪资所属员工', referenceColumns: [{ parentColumn: 'emp_id', childColumn: 'emp_id' }] }
        },
        {
            id: 'e_attend_emp', type: 'edge', sourceNodeId: 'n_attendance', targetNodeId: 'n_employee',
            properties: { relationsName: '考勤所属员工', referenceColumns: [{ parentColumn: 'emp_id', childColumn: 'emp_id' }] }
        },
        {
            id: 'e_proj_dept', type: 'edge', sourceNodeId: 'n_project', targetNodeId: 'n_department',
            properties: { relationsName: '项目所属部门', referenceColumns: [{ parentColumn: 'dept_id', childColumn: 'dept_id' }] }
        },
        {
            id: 'e_proj_mgr', type: 'edge', sourceNodeId: 'n_project', targetNodeId: 'n_employee',
            properties: { relationsName: '项目经理', referenceColumns: [{ parentColumn: 'manager_id', childColumn: 'emp_id' }] }
        },
        {
            id: 'e_member_proj', type: 'edge', sourceNodeId: 'n_proj_member', targetNodeId: 'n_project',
            properties: { relationsName: '成员所属项目', referenceColumns: [{ parentColumn: 'project_id', childColumn: 'project_id' }] }
        },
        {
            id: 'e_member_emp', type: 'edge', sourceNodeId: 'n_proj_member', targetNodeId: 'n_employee',
            properties: { relationsName: '成员关联员工', referenceColumns: [{ parentColumn: 'emp_id', childColumn: 'emp_id' }] }
        },
        {
            id: 'e_task_proj', type: 'edge', sourceNodeId: 'n_task', targetNodeId: 'n_project',
            properties: { relationsName: '任务所属项目', referenceColumns: [{ parentColumn: 'project_id', childColumn: 'project_id' }] }
        },
        {
            id: 'e_task_emp', type: 'edge', sourceNodeId: 'n_task', targetNodeId: 'n_employee',
            properties: { relationsName: '任务负责人', referenceColumns: [{ parentColumn: 'assignee_id', childColumn: 'emp_id' }] }
        },
        {
            id: 'e_log_task', type: 'edge', sourceNodeId: 'n_task_log', targetNodeId: 'n_task',
            properties: { relationsName: '日志所属任务', referenceColumns: [{ parentColumn: 'task_id', childColumn: 'task_id' }] }
        },
        {
            id: 'e_log_emp', type: 'edge', sourceNodeId: 'n_task_log', targetNodeId: 'n_employee',
            properties: { relationsName: '日志操作人', referenceColumns: [{ parentColumn: 'operator_id', childColumn: 'emp_id' }] }
        },
        {
            id: 'e_leave_emp', type: 'edge', sourceNodeId: 'n_leave', targetNodeId: 'n_employee',
            properties: { relationsName: '请假所属员工', referenceColumns: [{ parentColumn: 'emp_id', childColumn: 'emp_id' }] }
        },
        {
            id: 'e_contract_emp', type: 'edge', sourceNodeId: 'n_contract', targetNodeId: 'n_employee',
            properties: { relationsName: '合同所属员工', referenceColumns: [{ parentColumn: 'emp_id', childColumn: 'emp_id' }] }
        },
        {
            id: 'e_train_emp', type: 'edge', sourceNodeId: 'n_training', targetNodeId: 'n_employee',
            properties: { relationsName: '培训所属员工', referenceColumns: [{ parentColumn: 'emp_id', childColumn: 'emp_id' }] }
        },
        {
            id: 'e_train_proj', type: 'edge', sourceNodeId: 'n_training', targetNodeId: 'n_project',
            properties: { relationsName: '培训关联项目', referenceColumns: [{ parentColumn: 'project_id', childColumn: 'project_id' }] }
        },
    ]
}

// 演示用默认数据
export const defaultGraphData = {
    nodes: [
        {
            id: 'node_user',
            type: 'T-node',
            x: 200,
            y: 200,
            properties: {
                tableName: 'T_USER_INFO',
                tableLabelName: '用户信息表',
                tableTag: 'circle_1',
                metadataJson: {
                    columns: [
                        { columnName: 'user_id', fieldLabelName: '用户ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'user_name', fieldLabelName: '用户名', fieldType: 'string', maxLength: 64 },
                        { columnName: 'real_name', fieldLabelName: '真实姓名', fieldType: 'string', maxLength: 50 },
                        { columnName: 'email', fieldLabelName: '邮箱', fieldType: 'string', maxLength: 128 },
                        { columnName: 'phone', fieldLabelName: '手机号', fieldType: 'string', maxLength: 20 },
                        { columnName: 'dept_id', fieldLabelName: '部门ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'role_id', fieldLabelName: '角色ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'status', fieldLabelName: '状态', fieldType: 'string', maxLength: 2 },
                        { columnName: 'create_time', fieldLabelName: '创建时间', fieldType: 'datetime' },
                    ]
                }
            }
        },
        {
            id: 'node_dept',
            type: 'T-node',
            x: 650,
            y: 100,
            properties: {
                tableName: 'T_DEPARTMENT',
                tableLabelName: '部门信息表',
                tableTag: 'flag_2',
                metadataJson: {
                    columns: [
                        { columnName: 'dept_id', fieldLabelName: '部门ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'dept_name', fieldLabelName: '部门名称', fieldType: 'string', maxLength: 100 },
                        { columnName: 'parent_id', fieldLabelName: '上级部门', fieldType: 'string', maxLength: 32 },
                        { columnName: 'dept_level', fieldLabelName: '部门层级', fieldType: 'integer', maxLength: 10 },
                        { columnName: 'sort_order', fieldLabelName: '排序号', fieldType: 'integer', maxLength: 10 },
                        { columnName: 'leader', fieldLabelName: '负责人', fieldType: 'string', maxLength: 50 },
                    ]
                }
            }
        },
        {
            id: 'node_role',
            type: 'T-node',
            x: 650,
            y: 420,
            properties: {
                tableName: 'T_ROLE_INFO',
                tableLabelName: '角色信息表',
                tableTag: 'star_3',
                metadataJson: {
                    columns: [
                        { columnName: 'role_id', fieldLabelName: '角色ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'role_name', fieldLabelName: '角色名称', fieldType: 'string', maxLength: 64 },
                        { columnName: 'role_code', fieldLabelName: '角色编码', fieldType: 'string', maxLength: 32 },
                        { columnName: 'role_type', fieldLabelName: '角色类型', fieldType: 'string', maxLength: 2 },
                        { columnName: 'description', fieldLabelName: '描述', fieldType: 'string', maxLength: 256 },
                    ]
                }
            }
        },
        {
            id: 'node_order',
            type: 'T-node',
            x: 200,
            y: 550,
            properties: {
                tableName: 'T_ORDER_INFO',
                tableLabelName: '订单信息表',
                tableTag: 'circle_4',
                metadataJson: {
                    columns: [
                        { columnName: 'order_id', fieldLabelName: '订单ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'order_no', fieldLabelName: '订单编号', fieldType: 'string', maxLength: 32 },
                        { columnName: 'user_id', fieldLabelName: '用户ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'total_amount', fieldLabelName: '总金额', fieldType: 'double', maxLength: 16, scale: 2 },
                        { columnName: 'status', fieldLabelName: '订单状态', fieldType: 'string', maxLength: 2 },
                        { columnName: 'create_time', fieldLabelName: '下单时间', fieldType: 'datetime' },
                        { columnName: 'pay_time', fieldLabelName: '支付时间', fieldType: 'datetime' },
                    ]
                }
            }
        },
        {
            id: 'node_order_detail',
            type: 'T-node',
            x: 650,
            y: 700,
            properties: {
                tableName: 'T_ORDER_DETAIL',
                tableLabelName: '订单明细表',
                tableTag: 'flag_5',
                metadataJson: {
                    columns: [
                        { columnName: 'detail_id', fieldLabelName: '明细ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'order_id', fieldLabelName: '订单ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'product_id', fieldLabelName: '商品ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'quantity', fieldLabelName: '数量', fieldType: 'integer', maxLength: 10 },
                        { columnName: 'unit_price', fieldLabelName: '单价', fieldType: 'double', maxLength: 12, scale: 2 },
                        { columnName: 'subtotal', fieldLabelName: '小计', fieldType: 'double', maxLength: 14, scale: 2 },
                    ]
                }
            }
        },
        {
            id: 'node_product',
            type: 'T-node',
            x: 1100,
            y: 550,
            properties: {
                tableName: 'T_PRODUCT_INFO',
                tableLabelName: '商品信息表',
                tableTag: 'star_1',
                metadataJson: {
                    columns: [
                        { columnName: 'product_id', fieldLabelName: '商品ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'product_name', fieldLabelName: '商品名称', fieldType: 'string', maxLength: 200 },
                        { columnName: 'category_id', fieldLabelName: '分类ID', fieldType: 'string', maxLength: 32 },
                        { columnName: 'price', fieldLabelName: '价格', fieldType: 'double', maxLength: 12, scale: 2 },
                        { columnName: 'stock', fieldLabelName: '库存', fieldType: 'integer', maxLength: 10 },
                        { columnName: 'status', fieldLabelName: '状态', fieldType: 'string', maxLength: 2 },
                        { columnName: 'description', fieldLabelName: '商品描述', fieldType: 'text', maxLength: 2000 },
                    ]
                }
            }
        },
        {
            id: 'node_category',
            type: 'T-node',
            x: 1100,
            y: 200,
            properties: {
                tableName: 'T_CATEGORY',
                tableLabelName: '商品分类表',
                tableTag: 'flag_1',
                metadataJson: {
                    columns: [
                        { columnName: 'category_id', fieldLabelName: '分类ID', fieldType: 'string', maxLength: 32, primaryKey: true },
                        { columnName: 'category_name', fieldLabelName: '分类名称', fieldType: 'string', maxLength: 64 },
                        { columnName: 'parent_id', fieldLabelName: '上级分类', fieldType: 'string', maxLength: 32 },
                        { columnName: 'sort_order', fieldLabelName: '排序号', fieldType: 'integer', maxLength: 10 },
                        { columnName: 'icon', fieldLabelName: '图标', fieldType: 'string', maxLength: 128 },
                    ]
                }
            }
        },
    ],
    edges: [
        {
            id: 'edge_user_dept',
            type: 'edge',
            sourceNodeId: 'node_user',
            targetNodeId: 'node_dept',
            properties: {
                relationsName: '用户所属部门',
                relationsDesc: '用户通过dept_id关联部门表',
                referenceColumns: [{ parentColumn: 'dept_id', childColumn: 'dept_id' }]
            }
        },
        {
            id: 'edge_user_role',
            type: 'edge',
            sourceNodeId: 'node_user',
            targetNodeId: 'node_role',
            properties: {
                relationsName: '用户拥有角色',
                relationsDesc: '用户通过role_id关联角色表',
                referenceColumns: [{ parentColumn: 'role_id', childColumn: 'role_id' }]
            }
        },
        {
            id: 'edge_order_user',
            type: 'edge',
            sourceNodeId: 'node_order',
            targetNodeId: 'node_user',
            properties: {
                relationsName: '订单所属用户',
                relationsDesc: '订单通过user_id关联用户表',
                referenceColumns: [{ parentColumn: 'user_id', childColumn: 'user_id' }]
            }
        },
        {
            id: 'edge_detail_order',
            type: 'edge',
            sourceNodeId: 'node_order_detail',
            targetNodeId: 'node_order',
            properties: {
                relationsName: '明细所属订单',
                relationsDesc: '订单明细通过order_id关联订单表',
                referenceColumns: [{ parentColumn: 'order_id', childColumn: 'order_id' }]
            }
        },
        {
            id: 'edge_detail_product',
            type: 'edge',
            sourceNodeId: 'node_order_detail',
            targetNodeId: 'node_product',
            properties: {
                relationsName: '明细关联商品',
                relationsDesc: '订单明细通过product_id关联商品表',
                referenceColumns: [{ parentColumn: 'product_id', childColumn: 'product_id' }]
            }
        },
        {
            id: 'edge_product_category',
            type: 'edge',
            sourceNodeId: 'node_product',
            targetNodeId: 'node_category',
            properties: {
                relationsName: '商品所属分类',
                relationsDesc: '商品通过category_id关联分类表',
                referenceColumns: [{ parentColumn: 'category_id', childColumn: 'category_id' }]
            }
        },
    ]
}
