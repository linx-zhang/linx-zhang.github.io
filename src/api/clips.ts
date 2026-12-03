import { request } from '@/api/client'

/** 一条共享剪切板；read 是公开的，code 本身就是访问凭证 */
export interface ClipShare {
  code: string
  title: string
  body: string
  created_at: string
  expires_at: string
  /**
   * 当前请求者能否撤销这条。由后端用与 DELETE 相同的权限判断算出，
   * 所以本人和管理员（持 `clip:delete:any`）打开都能拿到 true。
   * 旧版本后端不返回该字段，按 `false` 处理即可。
   */
  can_revoke?: boolean
}

export interface CreateClipPayload {
  title?: string
  body: string
}

export const clipApi = {
  create(payload: CreateClipPayload): Promise<ClipShare> {
    return request<ClipShare>(
      '/clips',
      { method: 'POST', body: JSON.stringify(payload) },
      true,
    )
  },
  read(code: string): Promise<ClipShare> {
    // 带 token 只是为了拿到 can_revoke（是不是能撤）；读本身是公开的。
    // 所以 401 不清登录态：token 过期时后端会降级成匿名读，真出现 401 也不该
    // 把用户从别的页面里踢下线。
    return request<ClipShare>(
      `/clips/${encodeURIComponent(code)}`,
      {},
      true,
      { skipAuthReset: true },
    )
  },
  revoke(code: string): Promise<{ code: string }> {
    return request<{ code: string }>(
      `/clips/${encodeURIComponent(code)}`,
      { method: 'DELETE' },
      true,
    )
  },
}
