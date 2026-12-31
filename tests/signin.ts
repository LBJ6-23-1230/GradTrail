import type { Page } from 'playwright'
import assert from 'node:assert/strict'
const credentials = { username: 'learner', password: 'test-only-1234' }
export async function registerBrowser(page: Page, root: string) {
  const response = await page.request.post(root + '/api/v1/register', {
    headers: { 'X-Pace': '1' },
    data: credentials,
  })
  assert.equal(response.status(), 200)
}
export async function signIn(root: string) {
  const headers = { 'X-Pace': '1', 'Content-Type': 'application/json' }
  const { initial } = await (await fetch(root + '/api/v1/session', { headers })).json()
  const response = await fetch(root + '/api/v1/' + (initial ? 'register' : 'login'), {
    method: 'POST',
    headers,
    body: JSON.stringify(credentials),
  })
  assert.equal(response.status, 200)
  return response.headers.get('set-cookie')!.split(';')[0]
}
