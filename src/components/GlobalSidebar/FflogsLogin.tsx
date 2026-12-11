import {Trans} from '@lingui/react/macro'
import {observer} from 'mobx-react'
import {useCallback, useContext, useState} from 'react'
import {getClientId, startLogin} from 'reportSources/legacyFflogs/fflogsAuth'
import {StoreContext} from 'store'
import styles from './FflogsLogin.module.css'

/**
 * Sidebar setting to sign in to FF Logs. All FF Logs requests are made directly
 * from the browser with the user's own sign-in, so the API quota spent is theirs.
 */
export const FflogsLogin = observer(function FflogsLogin() {
	const {fflogsAuthStore} = useContext(StoreContext)
	const [failed, setFailed] = useState(false)
	const configured = getClientId() != null

	const onLogin = useCallback(() => {
		setFailed(false)
		startLogin().catch(() => setFailed(true))
	}, [])

	const onLogout = useCallback(() => {
		fflogsAuthStore.logout()
	}, [fflogsAuthStore])

	return (
		<div className={styles.container}>
			<div className={styles.label}>
				<Trans id="core.fflogs-login.label">FF Logs account</Trans>
			</div>

			{fflogsAuthStore.isLoggedIn ? (
				<div className={styles.form}>
					<span className={styles.status}>
						<Trans id="core.fflogs-login.signed-in">Signed in</Trans>
					</span>
					<button className={styles.button} type="button" onClick={onLogout}>
						<Trans id="core.fflogs-login.sign-out">Sign out</Trans>
					</button>
				</div>
			) : (
				<div className={styles.form}>
					<button className={styles.button} type="button" onClick={onLogin} disabled={!configured}>
						<Trans id="core.fflogs-login.sign-in">Sign in with FF Logs</Trans>
					</button>
				</div>
			)}

			{(failed || !configured) && (
				<div className={styles.error}>
					<Trans id="core.fflogs-login.not-configured">FF Logs sign-in is not set up for this build.</Trans>
				</div>
			)}

			<div className={styles.help}>
				<Trans id="core.fflogs-login.help">
					Reports are loaded straight from FF Logs with your own account, using your own API quota. Signing in also lets you open your private reports.
				</Trans>
			</div>
		</div>
	)
})
