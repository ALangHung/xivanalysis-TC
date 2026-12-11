import {Trans} from '@lingui/react/macro'
import {
	BaseError,
	FflogsClientNotConfiguredError,
	FflogsLoginExpiredError,
	FflogsLoginFailedError,
	FflogsLoginRequiredError,
	Severity,
	SEVERITY,
} from 'errors'
import {ReactNode} from 'react'
import {startLogin} from 'reportSources/legacyFflogs/fflogsAuth'
import {Button, Message, MessageProps} from 'semantic-ui-react'

// Error type render config
const ERROR_PROPS: Record<Severity, Partial<MessageProps>> = {
	[SEVERITY.ERROR]: {
		error: true,
		icon: 'times circle outline',
	},
	[SEVERITY.WARNING]: {
		warning: true,
		icon: 'warning sign',
	},
}

export type ErrorMessageProps = {
	error: Error & Partial<BaseError>
}

interface LocalisedText {
	header: ReactNode
	detail: ReactNode
	/** Offer a sign-in button with the message. */
	signIn?: boolean
}

// Translated copy for errors whose text should follow the site language.
function getLocalisedText(error: Error): LocalisedText | undefined {
	if (error instanceof FflogsLoginRequiredError) {
		return {
			header: <Trans id="core.error.fflogs-login-required.header">Sign in to FF Logs to continue.</Trans>,
			detail: <Trans id="core.error.fflogs-login-required.detail">xivanalysis loads reports from FF Logs with your own FF Logs account, so the API quota used is yours. Sign in with FF Logs, then this page will load.</Trans>,
			signIn: true,
		}
	}
	if (error instanceof FflogsLoginExpiredError) {
		return {
			header: <Trans id="core.error.fflogs-login-expired.header">Your FF Logs sign-in has expired.</Trans>,
			detail: <Trans id="core.error.fflogs-login-expired.detail">FF Logs no longer accepts the sign-in saved in this browser. Sign in with FF Logs again to continue.</Trans>,
			signIn: true,
		}
	}
	if (error instanceof FflogsLoginFailedError) {
		return {
			header: <Trans id="core.error.fflogs-login-failed.header">Signing in to FF Logs did not complete.</Trans>,
			detail: <Trans id="core.error.fflogs-login-failed.detail">FF Logs sent you back, but the sign-in could not be finished. Try signing in again.</Trans>,
			signIn: true,
		}
	}
	if (error instanceof FflogsClientNotConfiguredError) {
		return {
			header: <Trans id="core.error.fflogs-not-configured.header">FF Logs sign-in is not set up.</Trans>,
			detail: <Trans id="core.error.fflogs-not-configured.detail">This build has no FF Logs client ID. Set REACT_APP_FFLOGS_CLIENT_ID to a public FF Logs API client whose redirect URLs include this site, then rebuild.</Trans>,
		}
	}
	return undefined
}

export function ErrorMessage({error}: ErrorMessageProps) {
	const localised = getLocalisedText(error)
	return (
		<Message
			{...(ERROR_PROPS[error.severity || SEVERITY.ERROR])}
			header={localised?.header ?? (error.message || error.toString())}
			content={<>
				<p>
					{localised?.detail ?? (error.detail || (
						<Trans id="core.error.unknown">xivanalysis encountered an unknown error. If this issue persists, let us know on Discord.</Trans>
					))}
					{error.inner && <pre>{error.inner.toString()}</pre>}
				</p>
				{localised?.signIn && (
					<Button primary onClick={() => { startLogin().catch(() => undefined) }}>
						<Trans id="core.fflogs-login.sign-in">Sign in with FF Logs</Trans>
					</Button>
				)}
			</>}
		/>
	)
}
