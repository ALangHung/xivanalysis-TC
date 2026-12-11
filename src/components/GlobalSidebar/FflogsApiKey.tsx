import {Trans, useLingui} from '@lingui/react/macro'
import {InvalidApiKeyError, MissingApiKeyError} from 'errors'
import {observer} from 'mobx-react'
import {FormEvent, useCallback, useContext, useState} from 'react'
import {StoreContext} from 'store'
import styles from './FflogsApiKey.module.css'

const FFLOGS_PROFILE_URL = 'https://www.fflogs.com/profile'

/**
 * Sidebar setting for the user's own FF Logs V1 client key. All FF Logs
 * requests are made directly from the browser with this key, so the API
 * quota spent is the user's own.
 */
export const FflogsApiKey = observer(function FflogsApiKey() {
	const {fflogsApiKeyStore, globalErrorStore} = useContext(StoreContext)
	const {t} = useLingui()
	const [editing, setEditing] = useState(false)
	const [value, setValue] = useState('')

	const showForm = editing || !fflogsApiKeyStore.hasApiKey

	const onSubmit = useCallback((event: FormEvent) => {
		event.preventDefault()
		if (value.trim() === '') { return }

		fflogsApiKeyStore.setApiKey(value)
		setValue('')
		setEditing(false)

		// If the current page failed because of the key, reload so it's fetched again.
		const error = globalErrorStore.error
		if (error instanceof MissingApiKeyError || error instanceof InvalidApiKeyError) {
			window.location.reload()
		}
	}, [value, fflogsApiKeyStore, globalErrorStore])

	const onClear = useCallback(() => {
		fflogsApiKeyStore.clearApiKey()
		setEditing(false)
	}, [fflogsApiKeyStore])

	return (
		<div className={styles.container}>
			<div className={styles.label}>
				<Trans id="core.fflogs-api-key.label">FF Logs API key</Trans>
			</div>

			{showForm ? (
				<form className={styles.form} onSubmit={onSubmit}>
					<input
						className={styles.input}
						type="password"
						autoComplete="off"
						spellCheck={false}
						value={value}
						onChange={event => setValue(event.target.value)}
						placeholder={t({id: 'core.fflogs-api-key.placeholder', message: 'V1 client key'})}
						aria-label={t({id: 'core.fflogs-api-key.input-label', message: 'FF Logs V1 client key'})}
					/>
					<button className={styles.button} type="submit" disabled={value.trim() === ''}>
						<Trans id="core.fflogs-api-key.save">Save</Trans>
					</button>
					{editing && (
						<button className={styles.button} type="button" onClick={() => setEditing(false)}>
							<Trans id="core.fflogs-api-key.cancel">Cancel</Trans>
						</button>
					)}
				</form>
			) : (
				<div className={styles.form}>
					<span className={styles.status}>
						<Trans id="core.fflogs-api-key.saved">Saved in this browser</Trans>
					</span>
					<button className={styles.button} type="button" onClick={() => setEditing(true)}>
						<Trans id="core.fflogs-api-key.change">Change</Trans>
					</button>
					<button className={styles.button} type="button" onClick={onClear}>
						<Trans id="core.fflogs-api-key.remove">Remove</Trans>
					</button>
				</div>
			)}

			<div className={styles.help}>
				<Trans id="core.fflogs-api-key.help">
					Requests go straight to FF Logs with your key, using your own API quota. Create a V1 client key on your <a href={FFLOGS_PROFILE_URL} target="_blank" rel="noopener noreferrer">FF Logs profile</a>.
				</Trans>
			</div>
		</div>
	)
})
