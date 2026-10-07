export interface UserRecord {
  id: number;
  name: string;
  email: string;
  status: 'enabled' | 'disabled';
  role: 'admin' | 'operator' | 'viewer';
  createdAt: string;
}

export interface UserListQuery {
  keyword?: string;
  status?: string;
  page: number;
  pageSize: number;
  sortField?: string | null;
  sortOrder?: 'ascend' | 'descend' | null;
}

export interface UserListResult {
  list: UserRecord[];
  total: number;
}
