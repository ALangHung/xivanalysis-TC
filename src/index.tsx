import 'intersection-observer'
import 'whatwg-fetch'

import * as Sentry from '@sentry/browser'
import {FflogsLoginFailedError} from 'errors'
import ReactDOM from 'react-dom'
import {completeLoginFromRedirect} from 'reportSources/legacyFflogs/fflogsAuth'
import {globalErrorStore} from 'store/globalError'
import {Root} from './Root'

if (!Object.hasOwn(Symbol, 'metadata')) {
	Object.defineProperty(Symbol, 'metadata', {
		value: Symbol.for('Symbol.metadata'),
	})
}

// Keep FF Logs sign-in codes and tokens out of error reports and breadcrumbs.
const redactSecrets = (value: string) =>
	value
		.replace(/([?&](?:api_key|code|state|access_token)=)[^&#\s"\\]*/g, '$1[redacted]')
		.replace(/(Bearer )[A-Za-z0-9._~+/=-]+/g, '$1[redacted]')

// If we're in prod, boot up sentry
const {NODE_ENV, REACT_APP_VERSION, REACT_APP_SENTRY_DSN} = process.env
if (NODE_ENV === 'production' && REACT_APP_SENTRY_DSN) {
	Sentry.init({
		dsn: REACT_APP_SENTRY_DSN,
		environment: NODE_ENV,
		release: REACT_APP_VERSION,

		whitelistUrls: [
			// All our project's JavaScript should be loaded from /assets/
			/xivanalysis\.com\/assets/,
		],
		blacklistUrls: [
			// Browser Extensions
			/extensions\//i,
			/^chrome:\/\//i,
			// Translate sites break a fair few things
			/translate\.google/i,
			/naver\.net/i,
		],
		ignoreErrors: [
			// As I was saying, translate sites...
			'SecurityError',
		],

		beforeBreadcrumb: breadcrumb => JSON.parse(redactSecrets(JSON.stringify(breadcrumb))),
		beforeSend: event => JSON.parse(redactSecrets(JSON.stringify(event))),
	})
}

// Finish an FF Logs sign-in (if this page load is its redirect) before rendering,
// so the app starts at the page the user signed in from.
completeLoginFromRedirect()
	.catch(error => {

		console.error(error)
		Sentry.captureException(error)
		globalErrorStore.setGlobalError(new FflogsLoginFailedError())
	})
	.finally(() => {
		ReactDOM.render(<Root />, document.getElementById('root'))
	})

// Make sure there isn't a service worker running, it doesn't really work with what we do
// Code ✂️'d from CRA@2's generated thing
if ('serviceWorker' in navigator) {
	navigator.serviceWorker.ready.then(registration => {
		registration.unregister()
	})
}
