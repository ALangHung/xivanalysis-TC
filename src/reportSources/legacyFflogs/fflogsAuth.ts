import * as Errors from 'errors'
import {fflogsAuthStore} from 'store/fflogsAuth'

/**
 * Sign-in to FF Logs using the OAuth 2 authorization code flow with PKCE, the
 * flow FF Logs documents for browser apps that can't keep a client secret.
 * The resulting access token is used for the FF Logs v2 (GraphQL) user API.
 */

export const FFLOGS_URL = process.env.REACT_APP_FFLOGS_URL || 'https://www.fflogs.com'
const AUTHORIZE_URL = `${FFLOGS_URL}/oauth/authorize`
const TOKEN_URL = `${FFLOGS_URL}/oauth/token`

const STORAGE_PREFIX = 'fflogs-auth:'
const VERIFIER_KEY = `${STORAGE_PREFIX}verifier`
const STATE_KEY = `${STORAGE_PREFIX}state`
const RETURN_TO_KEY = `${STORAGE_PREFIX}return-to`

const VERIFIER_BYTES = 48
const STATE_BYTES = 24

export function getClientId(): string | undefined {
	return process.env.REACT_APP_FFLOGS_CLIENT_ID || undefined
}

/**
 * The address FF Logs sends the user back to. It must match one of the
 * redirect URLs registered on the FF Logs client exactly.
 */
export function getRedirectUri(): string {
	const base = (process.env.PUBLIC_URL || '').replace(/\/$/, '')
	return `${window.location.origin}${base}/`
}

function base64Url(bytes: Uint8Array): string {
	let binary = ''
	bytes.forEach(byte => { binary += String.fromCharCode(byte) })
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_')
		.replace(/=+$/, '')
}

function randomString(byteLength: number): string {
	const bytes = new Uint8Array(byteLength)
	window.crypto.getRandomValues(bytes)
	return base64Url(bytes)
}

export async function createCodeChallenge(verifier: string): Promise<string> {
	const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
	return base64Url(new Uint8Array(digest))
}

/** Send the user to FF Logs to sign in. They come back to getRedirectUri(). */
export async function startLogin(returnTo = window.location.pathname + window.location.search + window.location.hash) {
	const clientId = getClientId()
	if (clientId == null) {
		throw new Errors.FflogsClientNotConfiguredError()
	}

	const verifier = randomString(VERIFIER_BYTES)
	const state = randomString(STATE_BYTES)
	sessionStorage.setItem(VERIFIER_KEY, verifier)
	sessionStorage.setItem(STATE_KEY, state)
	sessionStorage.setItem(RETURN_TO_KEY, returnTo)

	const url = new URL(AUTHORIZE_URL)
	url.searchParams.set('client_id', clientId)
	url.searchParams.set('redirect_uri', getRedirectUri())
	url.searchParams.set('response_type', 'code')
	url.searchParams.set('state', state)
	url.searchParams.set('code_challenge', await createCodeChallenge(verifier))
	url.searchParams.set('code_challenge_method', 'S256')

	window.location.assign(url.toString())
}

interface TokenResponse {
	access_token?: string
	expires_in?: number
	error?: string
}

function clearPendingLogin() {
	sessionStorage.removeItem(VERIFIER_KEY)
	sessionStorage.removeItem(STATE_KEY)
	sessionStorage.removeItem(RETURN_TO_KEY)
}

/**
 * If the current page is FF Logs redirecting back after sign-in, exchange the
 * code for an access token and restore the page the user started from.
 * Returns true when a login was completed.
 */
export async function completeLoginFromRedirect(): Promise<boolean> {
	const params = new URLSearchParams(window.location.search)
	const code = params.get('code')
	const state = params.get('state')
	const error = params.get('error')
	const expectedState = sessionStorage.getItem(STATE_KEY)

	// Not a sign-in redirect we started.
	if (expectedState == null || state == null || (code == null && error == null)) {
		return false
	}

	const verifier = sessionStorage.getItem(VERIFIER_KEY)
	const returnTo = sessionStorage.getItem(RETURN_TO_KEY) || '/'
	clearPendingLogin()

	// Drop the code from the address bar whatever happens next.
	const restore = () => window.history.replaceState(null, '', returnTo)

	const clientId = getClientId()
	if (state !== expectedState || verifier == null || code == null || clientId == null) {
		restore()
		return false
	}

	try {
		const response = await fetch(TOKEN_URL, {
			method: 'POST',
			headers: {'Content-Type': 'application/x-www-form-urlencoded'},
			body: new URLSearchParams({
				grant_type: 'authorization_code',
				client_id: clientId,
				code,
				code_verifier: verifier,
				redirect_uri: getRedirectUri(),
			}).toString(),
		})
		const json: TokenResponse = await response.json().catch(() => ({}))
		if (!response.ok || json.access_token == null) {
			throw new Error(`FF Logs token request failed (${response.status}${json.error ? `: ${json.error}` : ''})`)
		}
		fflogsAuthStore.setToken(json.access_token, json.expires_in)
		return true
	} finally {
		restore()
	}
}
