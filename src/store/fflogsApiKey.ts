import {action, computed, observable} from 'mobx'

/**
 * Holds the user's own FFLogs v1 client key. Requests to FFLogs are made directly
 * from the browser using this key, so each user spends their own API quota rather
 * than a shared server key.
 *
 * The key is persisted to localStorage (see store/index.tsx) and is never sent
 * anywhere other than FFLogs itself.
 */
export class FflogsApiKeyStore {
	@observable accessor apiKey: string = ''

	@computed
	get hasApiKey() {
		return this.apiKey !== ''
	}

	@action
	setApiKey(value: string) {
		this.apiKey = value.trim()
	}

	@action
	clearApiKey() {
		this.apiKey = ''
	}
}

export const fflogsApiKeyStore = new FflogsApiKeyStore()
