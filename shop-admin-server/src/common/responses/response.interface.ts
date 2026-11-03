/**
 * 统一响应格式接口
 */
export interface IResponse<T = any> {
  /** 业务数据 */
  data: T;
  /** 业务状态码 */
  code: number;
  /** 提示信息 */
  message: string;
}

/**
 * 分页数据格式
 */
export interface IPaginatedData<T = any> {
  /** 数据列表 */
  list: T[];
  /** 总数 */
  total: number;
  /** 当前页 */
  page: number;
  /** 每页数量 */
  pageSize: number;
}

/**
 * 分页响应格式
 */
export interface IPaginatedResponse<T = any> extends IResponse<
  IPaginatedData<T>
> {}
