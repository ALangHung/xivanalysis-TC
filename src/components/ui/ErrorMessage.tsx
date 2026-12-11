import {Trans} from '@lingui/react/macro'
import {BaseError, InvalidApiKeyError, MissingApiKeyError, Severity, SEVERITY} from 'errors'
import {ReactNode} from 'react'
import {Message, MessageProps} from 'semantic-ui-react'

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

// Translated copy for errors whose text should follow the site language.
function getLocalisedText(error: Error): {header: ReactNode, detail: ReactNode} | undefined {
	if (error instanceof MissingApiKeyError) {
		return {
			header: <Trans id="core.error.fflogs-api-key-missing.header">FF Logs API key required.</Trans>,
			detail: <Trans id="core.error.fflogs-api-key-missing.detail">xivanalysis requests data from FF Logs using your own API key, so the API quota used is yours. Enter your FF Logs V1 client key under "FF Logs API key" in the sidebar, then try again. You can create one on your FF Logs profile page.</Trans>,
		}
	}
	if (error instanceof InvalidApiKeyError) {
		return {
			header: <Trans id="core.error.fflogs-api-key-invalid.header">FF Logs rejected your API key.</Trans>,
			detail: <Trans id="core.error.fflogs-api-key-invalid.detail">FF Logs did not accept the API key saved in the sidebar. Check that you copied your V1 client key correctly from your FF Logs profile page, save it again, and retry.</Trans>,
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
			content={<p>
				{localised?.detail ?? (error.detail || (
					<Trans id="core.error.unknown">xivanalysis encountered an unknown error. If this issue persists, let us know on Discord.</Trans>
				))}
				{error.inner && <pre>{error.inner.toString()}</pre>}
			</p>}
		/>
	)
}
