/**
 * @jest-environment jsdom
 */
import 'whatwg-fetch'
import * as Errors from 'errors'
import {fflogsApiKeyStore} from 'store/fflogsApiKey'

// The base URL is read when the module loads, so set it before requiring it.
process.env.REACT_APP_FFLOGS_V1_BASE_URL = 'https://www.fflogs.com/v1/'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {fetchFflogs, sanitiseUrl} = require('../fflogsApi') as typeof import('../fflogsApi')

const HTTP_OK = 200
const HTTP_UNAUTHORIZED = 401

describe('fetchFflogs', () => {
	const requested: string[] = []

	beforeAll(() => {
		window.fetch = jest.fn(async (input: RequestInfo) => {
			const url = typeof input === 'string' ? input : input.url
			requested.push(url)
			const status = url.includes('unauthorised') ? HTTP_UNAUTHORIZED : HTTP_OK
			return new Response('{"ok":true}', {status, headers: {'content-type': 'application/json'}})
		}) as unknown as typeof fetch
	})

	beforeEach(() => { requested.length = 0 })
	afterEach(() => fflogsApiKeyStore.clearApiKey())

	it('requires the user to have saved an API key', async () => {
		const error = await fetchFflogs('report/fights/abc', {}, undefined, 'read').catch(error => error)
		expect(error).toBeInstanceOf(Errors.MissingApiKeyError)
		expect(requested).toEqual([])
	})

	it("sends requests with the user's own key", async () => {
		fflogsApiKeyStore.setApiKey('  user-key  ')
		const result = await fetchFflogs('report/fights/abc', {translate: 'true'}, undefined, 'bypass')
		expect(result).toEqual({ok: true})
		expect(requested).toHaveLength(1)
		expect(requested[0]).toBe('https://www.fflogs.com/v1/report/fights/abc?translate=true&api_key=user-key')
	})

	it('reports a rejected key', async () => {
		fflogsApiKeyStore.setApiKey('user-key')
		const error = await fetchFflogs('report/fights/unauthorised', {}, undefined, 'read').catch(error => error)
		expect(error).toBeInstanceOf(Errors.InvalidApiKeyError)
	})
})

describe('sanitiseUrl', () => {
	it('removes the API key and cache flag', () => {
		expect(sanitiseUrl('https://www.fflogs.com/v1/report/events/abc?start=1&api_key=k&bypassCache=true'))
			.toBe('https://www.fflogs.com/v1/report/events/abc?start=1')
	})
})
