import {createCodeChallenge} from '../fflogsAuth'

// Node built-ins, loaded without Node typings (the project only has browser types).
/* eslint-disable @typescript-eslint/no-require-imports */
const nodeCrypto = require('crypto') as {
	webcrypto: Crypto
	createHash: (algorithm: string) => {update: (data: string) => {digest: (encoding: string) => string}}
}
const {TextEncoder: NodeTextEncoder} = require('util') as {TextEncoder: typeof TextEncoder}
/* eslint-enable @typescript-eslint/no-require-imports */

describe('createCodeChallenge', () => {
	beforeAll(() => {
		const scope = globalThis as unknown as {window?: object, TextEncoder?: unknown}
		scope.window ??= {}
		scope.TextEncoder = NodeTextEncoder
		Object.defineProperty(scope.window, 'crypto', {value: nodeCrypto.webcrypto, configurable: true})
	})

	it('is the unpadded base64url SHA-256 of the verifier (S256)', async () => {
		const verifier = 'dBjftJeZ4CVP-mJ92K9qS-1-I1Hse6uDd2TodbDgz6A'
		const expected = nodeCrypto.createHash('sha256').update(verifier).digest('base64')
			.replace(/\+/g, '-')
			.replace(/\//g, '_')
			.replace(/=+$/, '')
		const challenge = await createCodeChallenge(verifier)
		expect(challenge).toBe(expected)
		expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/)
	})
})

describe('startLogin', () => {
	const assign = jest.fn()
	const originalLocation = window.location

	beforeAll(() => {
		process.env.REACT_APP_FFLOGS_CLIENT_ID = '01a2643c-94d5-73ab-a2ff-f5003cf95455'
		const scope = window as unknown as {location?: unknown}
		delete scope.location
		scope.location = {
			origin: 'http://localhost:3000',
			pathname: '/fflogs/ntyvP8pRcbjTYAZ7/7',
			search: '?phase=2',
			hash: '',
			assign,
		}
	})

	afterAll(() => {
		(window as unknown as {location: Location}).location = originalLocation
	})

	it('sends the user to the FF Logs authorize page with a PKCE challenge', async () => {
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		const {startLogin, getRedirectUri} = require('../fflogsAuth') as typeof import('../fflogsAuth')
		await startLogin()

		expect(assign).toHaveBeenCalledTimes(1)
		const url = new URL(assign.mock.calls[0][0])
		expect(url.origin + url.pathname).toBe('https://www.fflogs.com/oauth/authorize')
		expect(url.searchParams.get('client_id')).toBe('01a2643c-94d5-73ab-a2ff-f5003cf95455')
		expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/')
		expect(url.searchParams.get('redirect_uri')).toBe(getRedirectUri())
		expect(url.searchParams.get('response_type')).toBe('code')
		expect(url.searchParams.get('code_challenge_method')).toBe('S256')
		expect(url.searchParams.get('state')).toBe(sessionStorage.getItem('fflogs-auth:state'))

		const verifier = sessionStorage.getItem('fflogs-auth:verifier') ?? ''
		expect(url.searchParams.get('code_challenge')).toBe(await createCodeChallenge(verifier))
		expect(sessionStorage.getItem('fflogs-auth:return-to')).toBe('/fflogs/ntyvP8pRcbjTYAZ7/7?phase=2')
	})
})
