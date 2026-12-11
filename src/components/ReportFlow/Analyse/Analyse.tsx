import * as Sentry from '@sentry/browser'
import {SidebarContent} from 'components/GlobalSidebar'
import {JobIcon} from 'components/ui/JobIcon'
import {NormalisedMessage} from 'components/ui/NormalisedMessage'
import {AnalysisLoader} from 'components/ui/SharedLoaders'
import {JOBS, ROLES} from 'data/JOBS'
import {Event} from 'event'
import {Meta} from 'parser/core/Meta'
import {Parser, Result} from 'parser/core/Parser'
import {useContext, useEffect, useMemo, useState} from 'react'
import {useSearchParams} from 'react-router-dom'
import {Actor, Pull, Report} from 'report'
import {ReportStore} from 'reportSources'
import {Header} from 'semantic-ui-react'
import {StoreContext} from 'store'
import styles from './Analyse.module.css'
import {detectPhases, sliceToPhase} from './phases'
import {PhaseSelector} from './PhaseSelector'
import {ResultSegment} from './ResultSegment'
import {SegmentLinkItem} from './SegmentLinkItem'
import {SegmentPositionProvider} from './SegmentPositionContext'

export interface AnalyseProps {
	reportStore: ReportStore
	meta: Meta
	report: Report
	pull: Pull
	actor: Actor
}

export function Analyse({
	reportStore,
	meta,
	report,
	pull,
	actor,
}: AnalyseProps) {
	const {globalErrorStore} = useContext(StoreContext)
	const [searchParams, setSearchParams] = useSearchParams()

	const [events, setEvents] = useState<Event[]>()
	const [results, setResults] = useState<readonly Result[]>()

	// Fetch the pull's events once - switching phase re-runs the analysis on them
	// without requesting anything from FF Logs again.
	useEffect(() => {
		let cancelled = false
		setEvents(undefined)
		reportStore.fetchEvents(pull.id, actor.id)
			.then(fetched => { if (!cancelled) { setEvents(fetched) } })
			.catch(error => {
				Sentry.captureException(error)
				globalErrorStore.setGlobalError(error)
			})
		return () => { cancelled = true }
	}, [reportStore, pull, actor, globalErrorStore])

	const phases = useMemo(
		() => events != null ? detectPhases(report, pull, events) : [],
		[report, pull, events],
	)

	const phaseParam = Number(searchParams.get('phase'))
	const selectedPhase = phases.find(phase => phase.number === phaseParam)

	const onSelectPhase = (phaseNumber?: number) => {
		const next = new URLSearchParams(searchParams)
		if (phaseNumber == null) {
			next.delete('phase')
		} else {
			next.set('phase', phaseNumber.toString())
		}
		setSearchParams(next, {replace: true})
	}

	useEffect(() => {
		if (events == null) { return }

		let cancelled = false
		setResults(undefined)

		// Modules may annotate events as they process them, so give each run its own copy.
		const sliced = selectedPhase != null
			? sliceToPhase(pull, structuredClone(events), selectedPhase)
			: {pull, events: structuredClone(events)}

		analyseEvents(meta, report, sliced.pull, actor, sliced.events)
			.then(analysed => { if (!cancelled) { setResults(analysed) } })
			.catch(error => {
				Sentry.captureException(error)
				globalErrorStore.setGlobalError(error)
			})
		return () => { cancelled = true }
	}, [meta, report, pull, actor, events, selectedPhase, globalErrorStore])

	if (results == null) {
		return <AnalysisLoader/>
	}

	const job = JOBS[actor.job]
	const role = ROLES[job.role]

	return (
		<SegmentPositionProvider>
			<SidebarContent>
				{job && (
					<Header className={styles.header}>
						<JobIcon job={job}/>
						<Header.Content>
							<NormalisedMessage message={job.name}/>
							<Header.Subheader>
								<NormalisedMessage message={role.name}/>
							</Header.Subheader>
						</Header.Content>
					</Header>
				)}

				{results.map((result, index) => (
					<SegmentLinkItem
						key={result.handle}
						index={index}
						result={result}
					/>
				))}
			</SidebarContent>

			<div className={styles.resultsContainer}>
				{phases.length > 0 && (
					<PhaseSelector
						phases={phases}
						pull={pull}
						selected={selectedPhase}
						onSelect={onSelectPhase}
					/>
				)}
				{results.map((result, index) => (
					<ResultSegment key={result.handle} index={index} result={result}/>
				))}
			</div>
		</SegmentPositionProvider>
	)
}

async function analyseEvents(
	meta: Meta,
	report: Report,
	pull: Pull,
	actor: Actor,
	events: Event[],
) {
	// Build the base parser instance
	const parser = new Parser({
		meta,
		report,
		pull,
		actor,
	})

	await parser.configure()

	// TODO: Batching?
	parser.parseEvents({events})

	return parser.generateResults()
}
