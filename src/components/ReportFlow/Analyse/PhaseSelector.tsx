import {Trans} from '@lingui/react/macro'
import {Segment} from 'akkd'
import classNames from 'classnames'
import {Pull} from 'report'
import {formatDuration} from 'utilities'
import {Phase} from './phases'
import styles from './PhaseSelector.module.css'

export interface PhaseSelectorProps {
	phases: Phase[]
	pull: Pull
	selected?: Phase
	onSelect: (phaseNumber?: number) => void
}

/** Lets the user limit the analysis to a single phase of the pull. */
export function PhaseSelector({phases, pull, selected, onSelect}: PhaseSelectorProps) {
	const relative = (timestamp: number) => formatDuration(timestamp - pull.timestamp, {secondPrecision: 0})

	return (
		<Segment className={styles.container}>
			<div className={styles.title}>
				<Trans id="core.analyse.phase.title">Phase</Trans>
			</div>

			<div className={styles.options}>
				<button
					type="button"
					className={classNames(styles.option, selected == null && styles.active)}
					onClick={() => onSelect(undefined)}
				>
					<Trans id="core.analyse.phase.full">Full pull</Trans>
					<span className={styles.time}>{formatDuration(pull.duration)}</span>
				</button>

				{phases.map(phase => (
					<button
						key={phase.number}
						type="button"
						className={classNames(styles.option, selected?.number === phase.number && styles.active)}
						onClick={() => onSelect(phase.number)}
						title={phase.name}
					>
						{phase.name ?? `P${phase.number}`}
						<span className={styles.time}>{relative(phase.start)} – {relative(phase.end)}</span>
					</button>
				))}
			</div>

			<div className={styles.note}>
				<Trans id="core.analyse.phase.note">
					Phases come from the transitions FF Logs records, or from periods where no enemy can be targeted when it has none. Analysis of a single phase starts fresh at the phase boundary, so some metrics may differ slightly from the full pull.
				</Trans>
			</div>
		</Segment>
	)
}
