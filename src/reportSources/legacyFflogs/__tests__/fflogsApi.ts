/**
 * @jest-environment jsdom
 */
/* eslint-disable @typescript-eslint/no-magic-numbers */
import 'whatwg-fetch'
import * as Errors from 'errors'
import {fflogsAuthStore} from 'store/fflogsAuth'
import {ActorType, FflogsEvent, ProcessedReportFightsResponse, ReportLanguage} from '../eventTypes'
import {adaptV2Report, mergeEventLists, queryFflogs, V2Report} from '../fflogsApi'

const HTTP_OK = 200
const HTTP_UNAUTHORIZED = 401

describe('queryFflogs', () => {
	const requests: Array<{url: string, init?: RequestInit}> = []
	let status = HTTP_OK
	let body: unknown = {data: {ok: true}}

	beforeAll(() => {
		window.fetch = jest.fn(async (input: RequestInfo, init?: RequestInit) => {
			requests.push({url: typeof input === 'string' ? input : input.url, init})
			return new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}})
		}) as unknown as typeof fetch
	})

	beforeEach(() => {
		requests.length = 0
		status = HTTP_OK
		body = {data: {ok: true}}
	})
	afterEach(() => fflogsAuthStore.logout())

	it('requires the user to be signed in', async () => {
		const error = await queryFflogs('{ x }', {}).catch(error => error)
		expect(error).toBeInstanceOf(Errors.FflogsLoginRequiredError)
		expect(requests).toEqual([])
	})

	it("posts to the v2 user API with the user's token", async () => {
		fflogsAuthStore.setToken('user-token', 3600)
		const result = await queryFflogs('{ x }', {code: 'abc'})
		expect(result).toEqual({ok: true})
		expect(requests).toHaveLength(1)
		expect(requests[0].url).toBe('https://www.fflogs.com/api/v2/user')
		expect(requests[0].init?.method).toBe('POST')
		expect((requests[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer user-token')
		expect(JSON.parse(requests[0].init?.body as string)).toEqual({query: '{ x }', variables: {code: 'abc'}})
	})

	it('signs the user out when FF Logs rejects the token', async () => {
		fflogsAuthStore.setToken('user-token', 3600)
		status = HTTP_UNAUTHORIZED
		const error = await queryFflogs('{ x }', {}).catch(error => error)
		expect(error).toBeInstanceOf(Errors.FflogsLoginExpiredError)
		expect(fflogsAuthStore.isLoggedIn).toBe(false)
	})

	it('treats an expired token as signed out without sending it', async () => {
		fflogsAuthStore.setToken('user-token', 1)
		const error = await queryFflogs('{ x }', {}).catch(error => error)
		expect(error).toBeInstanceOf(Errors.FflogsLoginExpiredError)
		expect(requests).toEqual([])
	})

	it('maps a missing or private report to ReportNotFoundError', async () => {
		fflogsAuthStore.setToken('user-token', 3600)
		body = {data: {reportData: {report: null}}, errors: [{message: 'You do not have permission to view this report.'}]}
		const error = await queryFflogs('{ x }', {}).catch(error => error)
		expect(error).toBeInstanceOf(Errors.ReportNotFoundError)
	})
})

describe('adaptV2Report', () => {
	const report: V2Report = {
		title: 'Raid night',
		startTime: 1_700_000_000_000,
		endTime: 1_700_000_900_000,
		fights: [{
			id: 7,
			encounterID: 1079,
			name: 'Futures Rewritten',
			kill: false,
			difficulty: 100,
			size: 8,
			bossPercentage: 45.67,
			fightPercentage: 12.34,
			startTime: 1000,
			endTime: 601000,
			combatTime: 590000,
			gameZone: {id: 1238, name: 'Futures Rewritten (Ultimate)'},
			phaseTransitions: [{id: 1, startTime: 1000}, {id: 2, startTime: 200000}],
			friendlyPlayers: [1],
			friendlyNPCs: [{id: 3, gameID: 0, instanceCount: 1}],
			friendlyPets: [{id: 4, gameID: 1398, petOwner: 1}],
			enemyNPCs: [{id: 10, gameID: 17841, instanceCount: 2, groupCount: 1}],
			enemyPets: [],
		}],
		phases: [{encounterID: 1079,
			phases: [
				{id: 2, name: 'P2: Usurper of Frost', isIntermission: false},
				{id: 1, name: 'P1: Fatebreaker', isIntermission: false},
			]}],
		masterData: {
			lang: 'en',
			actors: [
				{id: 1, gameID: 0, name: 'Player One', type: 'Player', subType: 'WhiteMage'},
				{id: 3, gameID: 0, name: 'Limit Break', type: 'Player', subType: 'LimitBreak'},
				{id: 4, gameID: 1398, name: 'Liturgic Bell', type: 'Pet', subType: 'Pet', petOwner: 1},
				{id: 10, gameID: 17841, name: 'Fatebreaker', type: 'NPC', subType: 'Boss'},
				{id: 11, gameID: 9020, name: 'Unused Add', type: 'NPC', subType: 'NPC'},
			],
		},
	}

	const adapted = adaptV2Report(report) as ProcessedReportFightsResponse

	it('converts fights to the v1 shape', () => {
		expect(adapted.start).toBe(report.startTime)
		expect(adapted.lang).toBe(ReportLanguage.ENGLISH)
		expect(adapted.fights).toEqual([expect.objectContaining({
			id: 7,
			boss: 1079,
			zoneID: 1238,
			start_time: 1000,
			end_time: 601000,
			combatTime: 590000,
			bossPercentage: 4567,
			fightPercentage: 1234,
			phaseTransitions: [{id: 1, startTime: 1000}, {id: 2, startTime: 200000}],
		})])
	})

	it('sorts actors into friendlies, enemies and pets with their fights', () => {
		expect(adapted.friendlies.map(actor => [actor.id, actor.type, actor.fights])).toEqual([
			[1, ActorType.WHITE_MAGE, [{id: 7}]],
			[3, ActorType.LIMIT_BREAK, [{id: 7, instances: 1, groups: undefined}]],
		])
		expect(adapted.friendlyPets).toEqual([expect.objectContaining({id: 4, petOwner: 1, type: ActorType.PET})])
		expect(adapted.enemies.map(actor => [actor.id, actor.guid, actor.type, actor.fights])).toEqual([
			[10, 17841, ActorType.BOSS, [{id: 7, instances: 2, groups: 1}]],
			[11, 9020, ActorType.NPC, []],
		])
	})

	it('orders phase names by phase ID', () => {
		expect(adapted.phases).toEqual([{
			boss: 1079,
			phases: ['P1: Fatebreaker', 'P2: Usurper of Frost'],
			intermissions: [false, false],
		}])
	})

	it('reports a report without fights as still processing', () => {
		expect(adaptV2Report({...report, fights: null}).processing).toBe(true)
	})
})

describe('mergeEventLists', () => {
	const event = (timestamp: number, type: string, sourceID: number) =>
		({timestamp, type, sourceID}) as unknown as FflogsEvent

	it('merges by timestamp and drops events returned for both sides', () => {
		const shared = event(20, 'targetabilityupdate', 10)
		const merged = mergeEventLists(
			[event(10, 'cast', 1), {...shared}, event(30, 'damage', 1)],
			[event(15, 'cast', 10), {...shared}, event(30, 'cast', 10)],
		)
		expect(merged.map(e => [e.timestamp, e.type])).toEqual([
			[10, 'cast'],
			[15, 'cast'],
			[20, 'targetabilityupdate'],
			[30, 'damage'],
			[30, 'cast'],
		])
	})
})
