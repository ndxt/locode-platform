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
                relationName: '用户所属部门',
                relationComment: '用户通过dept_id关联部门表',
                columns: [{ sourceColumn: 'dept_id', targetColumn: 'dept_id' }]
            }
        },
        {
            id: 'edge_user_role',
            type: 'edge',
            sourceNodeId: 'node_user',
            targetNodeId: 'node_role',
            properties: {
                relationName: '用户拥有角色',
                relationComment: '用户通过role_id关联角色表',
                columns: [{ sourceColumn: 'role_id', targetColumn: 'role_id' }]
            }
        },
        {
            id: 'edge_order_user',
            type: 'edge',
            sourceNodeId: 'node_order',
            targetNodeId: 'node_user',
            properties: {
                relationName: '订单所属用户',
                relationComment: '订单通过user_id关联用户表',
                columns: [{ sourceColumn: 'user_id', targetColumn: 'user_id' }]
            }
        },
        {
            id: 'edge_detail_order',
            type: 'edge',
            sourceNodeId: 'node_order_detail',
            targetNodeId: 'node_order',
            properties: {
                relationName: '明细所属订单',
                relationComment: '订单明细通过order_id关联订单表',
                columns: [{ sourceColumn: 'order_id', targetColumn: 'order_id' }]
            }
        },
        {
            id: 'edge_detail_product',
            type: 'edge',
            sourceNodeId: 'node_order_detail',
            targetNodeId: 'node_product',
            properties: {
                relationName: '明细关联商品',
                relationComment: '订单明细通过product_id关联商品表',
                columns: [{ sourceColumn: 'product_id', targetColumn: 'product_id' }]
            }
        },
        {
            id: 'edge_product_category',
            type: 'edge',
            sourceNodeId: 'node_product',
            targetNodeId: 'node_category',
            properties: {
                relationName: '商品所属分类',
                relationComment: '商品通过category_id关联分类表',
                columns: [{ sourceColumn: 'category_id', targetColumn: 'category_id' }]
            }
        },
    ]
}
