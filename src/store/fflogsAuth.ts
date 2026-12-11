import {action, computed, observable} from 'mobx'

/** Treat tokens as expired slightly early, so a request doesn't race the expiry. */
const EXPIRY_MARGIN = 60_000

/**
 * Holds the FF Logs access token the user obtained by signing in to FF Logs
 * (OAuth authorization code flow with PKCE). Requests to the FF Logs v2 API are
 * made directly from the browser with this token, so each user spends their own
 * API quota rather than a shared server key.
 *
 * The token is persisted to localStorage (see store/index.tsx) and is never sent
 * anywhere other than FF Logs itself.
 */
export class FflogsAuthStore {
	@observable accessor accessToken: string = ''
	/** Epoch ms at which the access token expires. 0 when unknown. */
	@observable accessor expiresAt: number = 0

	@computed
	get isLoggedIn() {
		return this.accessToken !== '' && !this.isExpired()
	}

	isExpired(now = Date.now()) {
		return this.expiresAt !== 0 && now >= this.expiresAt - EXPIRY_MARGIN
	}

	@action
	setToken(accessToken: string, expiresInSeconds?: number) {
		this.accessToken = accessToken
		this.expiresAt = expiresInSeconds != null && expiresInSeconds > 0
			? Date.now() + expiresInSeconds * 1000
			: 0
	}

	@action
	logout() {
		this.accessToken = ''
		this.expiresAt = 0
	}
}

export const fflogsAuthStore = new FflogsAuthStore()
