import * as Sentry from '@sentry/browser'
import * as Errors from 'errors'
import {action, observable, runInAction} from 'mobx'
import {globalErrorStore} from 'store/globalError'
import {settingsStore} from 'store/settings'
import {ProcessedReportFightsResponse, ReportFightsQuery, ReportFightsResponse} from './eventTypes'
import {fetchReportFights, getCache} from './fflogsApi'

interface UnloadedReport {
	loading: true
}
export interface Report extends ProcessedReportFightsResponse {
	code: string
	loading: false
}
export type PossiblyLoadedReport = UnloadedReport | Report

export class ReportStore {
	@observable accessor report: PossiblyLoadedReport | undefined

	@action
	clearReport() {
		this.report = undefined
	}

	@action
	private async fetchReport(code: string, params?: ReportFightsQuery) {
		this.report = {loading: true}

		const bypassCache =
			(params && params.bypassCache) || settingsStore.bypassCacheNextRequest
		settingsStore.setBypassCacheNextRequest(false)

		let response: ReportFightsResponse
		try {
			let cache: Cache | undefined
			try {
				cache = await getCache(code)
			} catch (error) {
				Sentry.captureException(error)
				cache = undefined
			}
			response = await fetchReportFights(code, cache, bypassCache ? 'bypass' : 'read')
		} catch (e) {
			const error = e instanceof Error ? e : new Error(Object.prototype.toString.call(e))

			// Something's gone wrong, clear report status then dispatch an error
			runInAction(() => {
				this.report = undefined
			})

			if (error instanceof Errors.GlobalError) {
				globalErrorStore.setGlobalError(error)
				return
			}

			globalErrorStore.setGlobalError(new Errors.UnknownApiError({inner: error}))
			return
		}

		// Report is still processing - clear the state and error
		if (
			response.processing
			|| response.enemies == null
			|| response.fights == null
			|| response.friendlies == null
			|| response.lang == null
		) {
			runInAction(() => this.report = undefined)
			globalErrorStore.setGlobalError(new Errors.ReportProcessingError())
			settingsStore.setBypassCacheNextRequest(true)
			return
		}

		// Save out the report. Assignment because >ts
		const processedResponse = response
		runInAction(() => {
			this.report = {
				...processedResponse,
				code,
				loading: false,
			}
		})
	}

	fetchReportIfNeeded(code: string) {
		if (this.report && (this.report.loading || code === this.report.code)) { return }
		this.fetchReport(code)
	}

	refreshReport() {
		if (!this.report || this.report.loading) { return }
		this.fetchReport(this.report.code, {bypassCache: true})
	}
}

export const reportStore = new ReportStore()
