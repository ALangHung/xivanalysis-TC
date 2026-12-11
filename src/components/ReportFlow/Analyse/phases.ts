import {Event, Events} from 'event'
import {Actor, Pull, Report, Team} from 'report'

/** A segment of a pull that can be analysed on its own. */
export interface Phase {
	/** 1-based phase number, as shown to the user. */
	number: number
	/** Phase name reported by FF Logs, if it could be matched. */
	name?: string
	/** Epoch timestamp (ms) at which the phase starts. */
	start: number
	/** Epoch timestamp (ms) at which the phase ends. */
	end: number
}

/** A gap with no targetable enemy at least this long separates two phases. */
const MIN_DOWNTIME = 5_000
/** Segments shorter than this are folded into the previous phase. */
const MIN_PHASE_DURATION = 10_000

interface Window {
	start: number
	end: number
}

/**
 * Detect the phases of a pull. Phase transitions reported by FF Logs are used
 * when available; otherwise phases are derived from the events, from periods
 * where every enemy is untargetable (transitions, cutscenes, intermissions).
 *
 * Returns an empty array if the pull does not appear to have multiple phases.
 */
export function detectPhases(report: Report, pull: Pull, events: readonly Event[]): Phase[] {
	const reported = getReportedPhases(report, pull)
	if (reported.length >= 2) {
		return reported
	}
	return detectPhasesFromEvents(report, pull, events)
}

/** Phases from the transitions FF Logs observed for this pull. */
export function getReportedPhases(report: Report, pull: Pull): Phase[] {
	if (report.meta.source !== 'legacyFflogs') { return [] }
	const fight = report.meta.fights.find(fight => fight.id.toString() === pull.id)
	const transitions = fight?.phaseTransitions
	if (fight == null || transitions == null || transitions.length === 0) { return [] }

	const pullStart = pull.timestamp
	const pullEnd = pull.timestamp + pull.duration
	const names = report.meta.phases?.find(phase => phase.boss === fight.boss)?.phases

	const sorted = [...transitions]
		.map(transition => ({id: transition.id, start: report.meta.start + transition.startTime}))
		.sort((a, b) => a.start - b.start)
		.filter(transition => transition.start < pullEnd)

	return sorted.map((transition, index) => ({
		number: index + 1,
		name: names?.[transition.id - 1],
		start: index === 0 ? pullStart : Math.max(pullStart, transition.start),
		end: index === sorted.length - 1 ? pullEnd : Math.min(pullEnd, sorted[index + 1].start),
	}))
}

function detectPhasesFromEvents(report: Report, pull: Pull, events: readonly Event[]): Phase[] {
	const pullStart = pull.timestamp
	const pullEnd = pull.timestamp + pull.duration

	const foes = new Set<Actor['id']>(
		pull.actors
			.filter(actor => actor.team === Team.FOE && actor.kind !== 'unknown')
			.map(actor => actor.id),
	)

	// Track which foes are currently targetable, opening an "uptime" window
	// whenever at least one is.
	const targetable = new Set<Actor['id']>()
	const seen = new Set<Actor['id']>()
	const uptime: Window[] = []
	let windowStart: number | undefined

	const setTargetable = (actor: Actor['id'], value: boolean, timestamp: number) => {
		if (!foes.has(actor)) { return }
		seen.add(actor)
		const wasEmpty = targetable.size === 0
		if (value) {
			targetable.add(actor)
		} else {
			targetable.delete(actor)
		}
		if (wasEmpty && targetable.size > 0) {
			windowStart = timestamp
		} else if (!wasEmpty && targetable.size === 0 && windowStart != null) {
			uptime.push({start: windowStart, end: timestamp})
			windowStart = undefined
		}
	}

	// An actor that is hit before we've seen any targetability info for it is
	// treated as targetable from that point.
	const markTargeted = (actor: Actor['id'], timestamp: number) => {
		if (seen.has(actor)) { return }
		setTargetable(actor, true, timestamp)
	}

	for (const event of events) {
		if (event.timestamp < pullStart || event.timestamp > pullEnd) { continue }

		switch (event.type) {
		case 'actorUpdate':
			if (event.targetable != null) {
				setTargetable(event.actor, event.targetable, event.timestamp)
			}
			// Dead enemies can't be targeted.
			if (event.hp?.current === 0) {
				setTargetable(event.actor, false, event.timestamp)
			}
			break
		case 'action':
		case 'prepare':
			markTargeted(event.target, event.timestamp)
			break
		case 'damage':
			for (const {target} of event.targets) {
				markTargeted(target, event.timestamp)
			}
			break
		}
	}

	if (windowStart != null) {
		uptime.push({start: windowStart, end: pullEnd})
	}

	// Merge windows separated by short gaps, and fold tiny windows into the previous one.
	const merged: Window[] = []
	for (const window of uptime) {
		const previous = merged[merged.length - 1]
		if (
			previous != null
			&& (window.start - previous.end < MIN_DOWNTIME || window.end - window.start < MIN_PHASE_DURATION)
		) {
			previous.end = Math.max(previous.end, window.end)
			continue
		}
		merged.push({...window})
	}

	if (merged.length < 2) {
		return []
	}

	// Each phase runs from the start of its uptime to the start of the next one,
	// so downtime belongs to the phase it ends.
	const phases: Phase[] = merged.map((window, index) => ({
		number: index + 1,
		start: index === 0 ? pullStart : window.start,
		end: index === merged.length - 1 ? pullEnd : merged[index + 1].start,
	}))

	const names = getPhaseNames(report, pull)
	if (names != null && names.length === phases.length) {
		phases.forEach((phase, index) => { phase.name = names[index] })
	}

	return phases
}

/** Phase names FF Logs reports for this pull's encounter, if any. */
function getPhaseNames(report: Report, pull: Pull): string[] | undefined {
	if (report.meta.source !== 'legacyFflogs') { return }
	const fight = report.meta.fights.find(fight => fight.id.toString() === pull.id)
	if (fight == null) { return }
	return report.meta.phases?.find(phase => phase.boss === fight.boss)?.phases
}

type StatusApply = Events['statusApply']
type ActorUpdate = Events['actorUpdate']

/**
 * Restrict a pull and its events to a single phase. State that was established
 * before the phase starts - active statuses and the latest actor parameters -
 * is carried over as synthetic events at the phase start, so modules see a
 * consistent starting point.
 */
export function sliceToPhase(
	pull: Pull,
	events: readonly Event[],
	phase: Phase,
): {pull: Pull, events: Event[]} {
	const activeStatuses = new Map<string, StatusApply>()
	const actorState = new Map<Actor['id'], ActorUpdate>()
	const inPhase: Event[] = []

	const statusKey = (event: {source: string, target: string, status: number}) =>
		`${event.source}|${event.target}|${event.status}`

	for (const event of events) {
		if (event.timestamp >= phase.start) {
			if (event.timestamp <= phase.end) {
				inPhase.push(event)
			}
			continue
		}

		switch (event.type) {
		case 'statusApply':
			activeStatuses.set(statusKey(event), event)
			break
		case 'statusRemove':
			activeStatuses.delete(statusKey(event))
			break
		case 'actorUpdate': {
			const previous = actorState.get(event.actor)
			const next: ActorUpdate = {...previous, ...event}
			if (previous?.hp != null || event.hp != null) { next.hp = {...previous?.hp, ...event.hp} }
			if (previous?.mp != null || event.mp != null) { next.mp = {...previous?.mp, ...event.mp} }
			if (previous?.position != null || event.position != null) {
				next.position = {...previous?.position, ...event.position}
			}
			actorState.set(event.actor, next)
			break
		}
		}
	}

	const carried: Event[] = []

	for (const state of actorState.values()) {
		carried.push({...state, timestamp: phase.start})
	}

	for (const apply of activeStatuses.values()) {
		let duration = apply.duration
		if (duration != null) {
			duration -= phase.start - apply.timestamp
			if (duration <= 0) { continue }
		}
		carried.push({...apply, timestamp: phase.start, duration})
	}

	return {
		pull: {
			...pull,
			timestamp: phase.start,
			duration: phase.end - phase.start,
		},
		events: [...carried, ...inPhase],
	}
}
