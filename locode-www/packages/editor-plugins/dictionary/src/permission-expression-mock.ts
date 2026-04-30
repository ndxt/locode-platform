import type { PermissionPreviewHit, PermissionReferenceItem } from './types';

export const PERMISSION_QUICK_VARIABLES = [
  { key: 'L', label: '上一节点', tone: 'blue' },
  { key: 'P', label: '前一节点', tone: 'green' },
  { key: 'C', label: '发起人', tone: 'orange' },
  { key: 'F', label: '本节点机构', tone: 'purple' },
  { key: 'N', label: '本节点计算结果', tone: 'cyan' },
] as const;

export const PERMISSION_SYNTAX_ROWS = [
  { syntax: 'D("组织编码")', description: '根据机构代码过滤' },
  { syntax: 'DT("角色编码")', description: '根据机构角色过滤' },
  { syntax: 'DL("标签")', description: '根据机构标签过滤' },
  { syntax: 'GW("岗位编码")', description: '根据岗位过滤' },
  { syntax: 'XZ("行政级别")', description: '根据行政级别过滤' },
  { syntax: 'R(U) / R(U-) / R(U--)', description: '按汇报层级过滤' },
  { syntax: 'U("用户编码")', description: '指定用户' },
  { syntax: 'UT("用户类型")', description: '指定用户类型' },
  { syntax: 'UL("用户标签")', description: '指定用户标签' },
  { syntax: 'RO("系统角色")', description: '指定系统角色' },
] as const;

export const PERMISSION_REFERENCE_ITEMS: PermissionReferenceItem[] = [
  {
    id: 'permission-ref-user-bod',
    kind: 'user',
    code: 'UyMvOXn7',
    name: '孟波波',
    description: '财务部用户',
    meta: {
      loginName: 'mnbobo',
      department: '财务部',
      organizationPath: '华东大区 / 财务部',
    },
  },
  {
    id: 'permission-ref-user-lsy',
    kind: 'user',
    code: 'Ux92Kd11',
    name: '李思雨',
    description: '财务部用户',
    meta: {
      loginName: 'lisiyu',
      department: '财务部',
      organizationPath: '华东大区 / 财务部',
    },
  },
  {
    id: 'permission-ref-user-zhangwb',
    kind: 'user',
    code: 'Uzhangwb',
    name: '张文博',
    description: '财务部用户',
    meta: {
      loginName: 'zhangwb',
      department: '财务部',
      organizationPath: '华东大区 / 财务部',
    },
  },
  {
    id: 'permission-ref-user-wangjy',
    kind: 'user',
    code: 'Uwangjy',
    name: '王佳怡',
    description: '财务部用户',
    meta: {
      loginName: 'wangjy',
      department: '财务部',
      organizationPath: '华东大区 / 财务部',
    },
  },
  {
    id: 'permission-ref-org-finance',
    kind: 'organization',
    code: 'FINANCE',
    name: '财务部',
    description: '华东大区财务组织',
    meta: {
      parent: '华东大区',
      leader: '孟波波',
      headcount: 32,
      path: '总部 / 华东大区 / 财务部',
    },
  },
  {
    id: 'permission-ref-org-hr',
    kind: 'organization',
    code: 'HR',
    name: '人力资源部',
    description: '华东大区人力资源组织',
    meta: {
      parent: '华东大区',
      leader: '李思雨',
      headcount: 18,
      path: '总部 / 华东大区 / 人力资源部',
    },
  },
  {
    id: 'permission-ref-org-ops',
    kind: 'organization',
    code: 'OPERATIONS',
    name: '运营部',
    description: '华东大区运营组织',
    meta: {
      parent: '华东大区',
      leader: '赵天宇',
      headcount: 26,
      path: '总部 / 华东大区 / 运营部',
    },
  },
  {
    id: 'permission-ref-role-finance',
    kind: 'role',
    code: '财务角色',
    name: '财务角色',
    description: '系统角色',
    meta: {
      group: '财务管理',
      roleType: '系统角色',
    },
  },
  {
    id: 'permission-ref-role-approval',
    kind: 'role',
    code: '审批管理员',
    name: '审批管理员',
    description: '系统角色',
    meta: {
      group: '财务管理',
      roleType: '系统角色',
    },
  },
  {
    id: 'permission-ref-role-department-owner',
    kind: 'role',
    code: '部门负责人',
    name: '部门负责人',
    description: '业务角色',
    meta: {
      group: '财务管理',
      roleType: '业务角色',
    },
  },
  {
    id: 'permission-ref-job-manager',
    kind: 'job',
    code: 'JOB-MGR-001',
    name: '部门经理',
    description: '负责部门整体运营与管理工作。',
    meta: {
      category: '管理类',
      sequence: '管理序列',
      level: 'M3',
      applicableOrganization: '适用于全公司',
    },
  },
  {
    id: 'permission-ref-job-finance-director',
    kind: 'job',
    code: 'JOB-FINC-002',
    name: '财务主管',
    description: '负责财务团队日常管理。',
    meta: {
      category: '管理类',
      sequence: '管理序列',
      level: 'M2',
      applicableOrganization: '财务体系',
    },
  },
  {
    id: 'permission-ref-job-budget',
    kind: 'job',
    code: 'JOB-BUD-003',
    name: '预算分析师',
    description: '负责预算分析与经营指标跟踪。',
    meta: {
      category: '管理类',
      sequence: '管理序列',
      level: 'M2',
      applicableOrganization: '财务体系',
    },
  },
  {
    id: 'permission-ref-job-accounting',
    kind: 'job',
    code: 'JOB-ACC-001',
    name: '会计专员',
    description: '负责会计核算与凭证处理。',
    meta: {
      category: '专业类',
      sequence: '专业序列',
      level: 'P2',
      applicableOrganization: '财务体系',
    },
  },
];

export const PERMISSION_PREVIEW_HITS: PermissionPreviewHit[] = [
  {
    id: 'permission-preview-bod',
    userCode: 'UyMvOXn7',
    userName: '孟波波',
    loginName: 'bod',
    organization: '华东大区/财务部',
    source: '角色：财务角色',
  },
  {
    id: 'permission-preview-lsy',
    userCode: 'Ux92Kd11',
    userName: '李思雨',
    loginName: 'lsy',
    organization: '华东大区/财务部',
    source: '机构：上级一般部门',
  },
];
