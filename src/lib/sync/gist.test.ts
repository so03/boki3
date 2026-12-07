import { describe, expect, it } from 'vitest'
import { isRateLimited } from './gist'

const res = (status: number, body = '', headers: Record<string, string> = {}) => new Response(body, { status, headers })

describe('isRateLimited', () => {
  it('回数制限（一次・二次）を見分ける', async () => {
    expect(await isRateLimited(res(429))).toBe(true)
    expect(await isRateLimited(res(403, '{}', { 'x-ratelimit-remaining': '0' }))).toBe(true)
    expect(await isRateLimited(res(403, '{}', { 'retry-after': '60' }))).toBe(true)
    expect(await isRateLimited(res(403, '{"message":"You have exceeded a secondary rate limit."}'))).toBe(true)
    expect(await isRateLimited(res(403, '<html>secondary rate limit</html>'))).toBe(true)
  })

  it('権限不足などは回数制限とみなさない', async () => {
    expect(await isRateLimited(res(403, '{"message":"Resource not accessible by personal access token"}'))).toBe(false)
    expect(await isRateLimited(res(404, 'rate limit'))).toBe(false)
  })
})
