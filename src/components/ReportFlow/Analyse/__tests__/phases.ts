/* eslint-disable @typescript-eslint/no-magic-numbers */
import {Event} from 'event'
import {Actor, Pull, Report, Team} from 'report'
import {detectPhases, sliceToPhase} from '../phases'

const START = 1_000_000
const s = (seconds: number) => START + seconds * 1000

const actor = (id: string, team: Team): Actor => ({
	id,
	kind: id,
	name: id,
	team,
	playerControlled: team === Team.FRIEND,
	job: 'UNKNOWN',
} as Actor)

const pull: Pull = {
	id: '1',
	timestamp: START,
	duration: 300_000,
	encounter: {name: 'Test', duty: {id: 1, name: 'Test'}},
	actors: [actor('player', Team.FRIEND), actor('boss1', Team.FOE), actor('boss2', Team.FOE)],
}

const report = {meta: {source: 'test'}} as unknown as Report

const hit = (seconds: number, target: string): Event => ({
	type: 'damage',
	timestamp: s(seconds),
	source: 'player',
	cause: {type: 'action', action: 1},
	targets: [{target, amount: 1, overkill: 0, sourceModifier: 0, targetModifier: 0, bonusPercent: 0}],
} as Event)

const targetable = (seconds: number, actorId: string, value: boolean): Event => ({
	type: 'actorUpdate',
	timestamp: s(seconds),
	actor: actorId,
	targetable: value,
})

describe('detectPhases', () => {
	it('splits the pull at downtime between bosses', () => {
		const phases = detectPhases(report, pull, [
			hit(1, 'boss1'),
			targetable(100, 'boss1', false),
			targetable(130, 'boss2', true),
			hit(131, 'boss2'),
		])

		expect(phases).toEqual([
			{number: 1, start: START, end: s(130)},
			{number: 2, start: s(130), end: s(300)},
		])
	})

	it('ignores short gaps and returns nothing for a single phase', () => {
		const phases = detectPhases(report, pull, [
			hit(1, 'boss1'),
			targetable(100, 'boss1', false),
			targetable(102, 'boss1', true),
		])

		expect(phases).toEqual([])
	})
})

describe('sliceToPhase', () => {
	it('trims the pull and carries active statuses over', () => {
		const events: Event[] = [
			{type: 'statusApply', timestamp: s(50), source: 'player', target: 'player', status: 10, duration: 30_000},
			{type: 'statusApply', timestamp: s(60), source: 'player', target: 'player', status: 11, duration: 5_000},
			{type: 'actorUpdate', timestamp: s(70), actor: 'player', hp: {current: 50, maximum: 100}},
			hit(120, 'boss2'),
		]

		const sliced = sliceToPhase(pull, events, {number: 2, start: s(70), end: s(300)})

		expect(sliced.pull.timestamp).toBe(s(70))
		expect(sliced.pull.duration).toBe(230_000)
		// Status 11 expired before the phase started, status 10 has 10s left.
		expect(sliced.events).toEqual([
			{type: 'statusApply', timestamp: s(70), source: 'player', target: 'player', status: 10, duration: 10_000},
			{type: 'actorUpdate', timestamp: s(70), actor: 'player', hp: {current: 50, maximum: 100}},
			hit(120, 'boss2'),
		])
	})
})

describe('detectPhases with FF Logs phase transitions', () => {
	const reportStart = START - 10_000
	const fflogsReport = {
		meta: {
			source: 'legacyFflogs',
			start: reportStart,
			fights: [{id: 1,
				boss: 1079,
				phaseTransitions: [
					{id: 1, startTime: 10_000},
					{id: 2, startTime: 130_000},
					{id: 3, startTime: 250_000},
				]}],
			phases: [{boss: 1079, phases: ['P1', 'P2', 'P3']}],
		},
	} as unknown as Report

	it('uses the reported transitions and names, ignoring targetability', () => {
		const phases = detectPhases(fflogsReport, pull, [hit(1, 'boss1')])
		expect(phases).toEqual([
			{number: 1, name: 'P1', start: START, end: s(120)},
			{number: 2, name: 'P2', start: s(120), end: s(240)},
			{number: 3, name: 'P3', start: s(240), end: s(300)},
		])
	})
})
