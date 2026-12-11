import * as Sentry from '@sentry/browser'
import * as Errors from 'errors'
import {fflogsAuthStore} from 'store/fflogsAuth'
import {
	Actor,
	ActorFightInstance,
	ActorType,
	Fight,
	FflogsEvent,
	Pet,
	Phase,
	ProcessedReportFightsResponse,
	ReportFightsResponse,
	ReportLanguage,
} from './eventTypes'
import {FFLOGS_URL} from './fflogsAuth'
import {Report} from './legacyStore'

/**
 * Client for the FF Logs v2 (GraphQL) API, authorised with the access token the
 * user obtained by signing in to FF Logs. Responses are converted into the
 * shapes of the v1 API that the rest of the legacy adapter is written against.
 */

type CacheBehavior = 'read' | 'bypass'

const GRAPHQL_URL = `${FFLOGS_URL}/api/v2/user`
// Synthetic GET address used as the Cache API key for a GraphQL request.
const CACHE_KEY_BASE = `${FFLOGS_URL}/__xivanalysis-cache/v2`

const HTTP_UNAUTHORIZED = 401
const HTTP_TOO_MANY_REQUESTS = 429
const EVENTS_PAGE_LIMIT = 10000
const PERCENTAGE_SCALE = 100

interface GraphqlError {
	message: string
}

interface GraphqlResponse<T> {
	data?: T
	errors?: GraphqlError[]
}

const NOT_FOUND_PATTERN = /does not exist|permission|private/i

function getAccessToken(): string {
	if (fflogsAuthStore.accessToken === '') {
		throw new Errors.FflogsLoginRequiredError()
	}
	if (fflogsAuthStore.isExpired()) {
		fflogsAuthStore.logout()
		throw new Errors.FflogsLoginExpiredError()
	}
	return fflogsAuthStore.accessToken
}

export function toCacheKey(query: string, variables: Record<string, unknown>): string {
	const params = new URLSearchParams({q: query.replace(/\s+/g, ' ').trim(), v: JSON.stringify(variables)})
	return `${CACHE_KEY_BASE}?${params.toString()}`
}

async function readCache<T>(cache: Cache | undefined, key: string): Promise<T | undefined> {
	if (cache == null) { return }
	try {
		const response = await cache.match(key)
		return response != null ? await response.json() as T : undefined
	} catch (error) {
		// A failure here should not halt the program, it's just a cache.
		Sentry.captureException(error)
	}
}

async function writeCache(cache: Cache | undefined, key: string, data: unknown) {
	if (cache == null) { return }
	try {
		await cache.put(key, new Response(JSON.stringify(data), {headers: {'Content-Type': 'application/json'}}))
	} catch (error) {
		Sentry.withScope(scope => {
			scope.setExtras({error})
			Sentry.captureMessage('Failed to save response to cache.', Sentry.Severity.Warning)
		})
	}
}

/** Run a query against the FF Logs v2 user API. */
export async function queryFflogs<T>(
	query: string,
	variables: Record<string, unknown>,
	cache?: Cache,
	behavior: CacheBehavior = 'read',
	shouldCache: (data: T) => boolean = () => true,
): Promise<T> {
	const cacheKey = toCacheKey(query, variables)
	if (behavior === 'read') {
		const cached = await readCache<T>(cache, cacheKey)
		if (cached != null) { return cached }
	}

	const token = getAccessToken()

	let response: Response
	try {
		response = await window.fetch(GRAPHQL_URL, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({query, variables}),
		})
	} catch (error) {
		throw new Errors.UnknownApiError({inner: error instanceof Error ? error : new Error(String(error))})
	}

	if (response.status === HTTP_UNAUTHORIZED) {
		fflogsAuthStore.logout()
		throw new Errors.FflogsLoginExpiredError()
	}
	if (response.status === HTTP_TOO_MANY_REQUESTS) {
		throw new Errors.TooManyRequestsError()
	}

	const json: GraphqlResponse<T> | undefined = await response.json().catch(() => undefined)

	const errors = json?.errors ?? []
	if (errors.some(error => NOT_FOUND_PATTERN.test(error.message))) {
		throw new Errors.ReportNotFoundError()
	}
	if (!response.ok || errors.length > 0 || json?.data == null) {
		const message = errors.map(error => error.message).join('; ') || `HTTP ${response.status}`
		throw new Errors.UnknownApiError({inner: new Error(`FF Logs API: ${message}`)})
	}

	if (shouldCache(json.data)) {
		await writeCache(cache, cacheKey, json.data)
	}
	return json.data
}

// -----
// Report & fights
// -----

interface V2FightNpc {
	id: number
	gameID?: number
	instanceCount?: number
	groupCount?: number
	petOwner?: number
}

interface V2Fight {
	id: number
	encounterID: number
	name: string
	kill?: boolean | null
	difficulty?: number | null
	size?: number | null
	standardComposition?: boolean | null
	bossPercentage?: number | null
	fightPercentage?: number | null
	startTime: number
	endTime: number
	combatTime?: number | null
	gameZone?: {id: number, name?: string | null} | null
	phaseTransitions?: Array<{id: number, startTime: number}> | null
	friendlyPlayers?: number[] | null
	friendlyNPCs?: V2FightNpc[] | null
	friendlyPets?: V2FightNpc[] | null
	enemyNPCs?: V2FightNpc[] | null
	enemyPets?: V2FightNpc[] | null
}

interface V2Actor {
	id: number
	gameID: number
	name: string
	type: string
	subType?: string | null
	petOwner?: number | null
}

export interface V2Report {
	title: string
	startTime: number
	endTime: number
	fights?: V2Fight[] | null
	phases?: Array<{encounterID: number, phases: Array<{id: number, name: string, isIntermission?: boolean | null}>}> | null
	masterData?: {
		lang?: string | null
		actors?: V2Actor[] | null
	} | null
}

const FIGHT_NPC_FIELDS = 'id gameID instanceCount groupCount petOwner'

export const REPORT_QUERY = `
query XivaReport($code: String!) {
	reportData {
		report(code: $code) {
			title
			startTime
			endTime
			fights {
				id
				encounterID
				name
				kill
				difficulty
				size
				standardComposition
				bossPercentage
				fightPercentage
				startTime
				endTime
				combatTime
				gameZone { id name }
				phaseTransitions { id startTime }
				friendlyPlayers
				friendlyNPCs { ${FIGHT_NPC_FIELDS} }
				friendlyPets { ${FIGHT_NPC_FIELDS} }
				enemyNPCs { ${FIGHT_NPC_FIELDS} }
				enemyPets { ${FIGHT_NPC_FIELDS} }
			}
			phases {
				encounterID
				phases { id name isIntermission }
			}
			masterData(translate: true) {
				lang
				actors { id gameID name type subType petOwner }
			}
		}
	}
}`

interface ReportQueryResult {
	reportData?: {report?: V2Report | null} | null
}

const ACTOR_TYPES = new Set<string>(Object.values(ActorType))

function resolveActorType(actor: V2Actor): ActorType {
	const subType = actor.subType ?? ''
	if (ACTOR_TYPES.has(subType)) {
		return subType as ActorType
	}
	switch (actor.type) {
	case 'Pet': return ActorType.PET
	case 'NPC': return ActorType.NPC
	default: return ActorType.UNKNOWN
	}
}

const LANGUAGES = new Set<string>(Object.values(ReportLanguage))
const resolveLanguage = (lang?: string | null) =>
	lang != null && LANGUAGES.has(lang) ? lang as ReportLanguage : ReportLanguage.UNKNOWN

const toV1Percentage = (value?: number | null) =>
	value != null ? Math.round(value * PERCENTAGE_SCALE) : undefined

/** Convert a v2 report into the v1 `report/fights` response shape. */
export function adaptV2Report(report: V2Report): ReportFightsResponse {
	const shared = {
		title: report.title,
		start: report.startTime,
		end: report.endTime,
		owner: '',
		zone: 0,
	}

	if (report.fights == null || report.masterData?.actors == null) {
		return {...shared, exportedCharacters: [], processing: true}
	}

	const fights: Fight[] = report.fights.map(fight => ({
		id: fight.id,
		boss: fight.encounterID,
		name: fight.name,
		zoneID: fight.gameZone?.id ?? 0,
		zoneName: fight.gameZone?.name ?? '',
		difficulty: fight.difficulty ?? undefined,
		bossPercentage: toV1Percentage(fight.bossPercentage),
		fightPercentage: toV1Percentage(fight.fightPercentage),
		kill: fight.kill ?? undefined,
		size: fight.size ?? undefined,
		standardComposition: fight.standardComposition ?? undefined,
		start_time: fight.startTime,
		end_time: fight.endTime,
		// Optional in practice - pre-6.4 logs and trash have no combat time.
		combatTime: fight.combatTime as number,
		phaseTransitions: fight.phaseTransitions ?? undefined,
	}))

	// Which fights each actor took part in, and on which side.
	const friendlyIn = new Map<number, ActorFightInstance[]>()
	const enemyIn = new Map<number, ActorFightInstance[]>()
	const record = (map: Map<number, ActorFightInstance[]>, actorId: number, instance: ActorFightInstance) => {
		const list = map.get(actorId) ?? []
		list.push(instance)
		map.set(actorId, list)
	}
	const toInstance = (fightId: number, npc: V2FightNpc): ActorFightInstance => ({
		id: fightId,
		instances: npc.instanceCount ?? undefined,
		groups: npc.groupCount ?? undefined,
	})

	for (const fight of report.fights) {
		fight.friendlyPlayers?.forEach(id => record(friendlyIn, id, {id: fight.id}))
		for (const npc of [...fight.friendlyNPCs ?? [], ...fight.friendlyPets ?? []]) {
			record(friendlyIn, npc.id, toInstance(fight.id, npc))
		}
		for (const npc of [...fight.enemyNPCs ?? [], ...fight.enemyPets ?? []]) {
			record(enemyIn, npc.id, toInstance(fight.id, npc))
		}
	}

	const friendlies: Actor[] = []
	const enemies: Actor[] = []
	const friendlyPets: Pet[] = []
	const enemyPets: Pet[] = []

	for (const actor of report.masterData.actors) {
		const isFriendly = actor.type === 'Player' || friendlyIn.has(actor.id)
		const base: Actor = {
			guid: actor.gameID,
			id: actor.id,
			name: actor.name,
			type: resolveActorType(actor),
			fights: (isFriendly ? friendlyIn.get(actor.id) : enemyIn.get(actor.id)) ?? [],
		}

		if (actor.type === 'Pet' && actor.petOwner != null) {
			(isFriendly ? friendlyPets : enemyPets).push({...base, petOwner: actor.petOwner})
			continue
		}

		(isFriendly ? friendlies : enemies).push(base)
	}

	const phases: Phase[] = (report.phases ?? []).map(encounter => {
		const sorted = [...encounter.phases].sort((a, b) => a.id - b.id)
		const names: string[] = []
		const intermissions: boolean[] = []
		for (const phase of sorted) {
			names[phase.id - 1] = phase.name
			intermissions[phase.id - 1] = phase.isIntermission ?? false
		}
		return {boss: encounter.encounterID, phases: names, intermissions}
	})

	const processed: ProcessedReportFightsResponse = {
		...shared,
		fights,
		friendlies,
		enemies,
		friendlyPets,
		enemyPets,
		phases,
		lang: resolveLanguage(report.masterData.lang),
	}
	return processed
}

export async function fetchReportFights(code: string, cache: Cache | undefined, behavior: CacheBehavior) {
	const data = await queryFflogs<ReportQueryResult>(
		REPORT_QUERY,
		{code},
		cache,
		behavior,
		// Don't cache reports that are still being processed.
		result => result.reportData?.report?.fights != null,
	)

	const report = data.reportData?.report
	if (report == null) {
		throw new Errors.ReportNotFoundError()
	}

	return adaptV2Report(report)
}

// -----
// Events
// -----

export const EVENTS_QUERY = `
query XivaEvents($code: String!, $fightIDs: [Int], $startTime: Float, $endTime: Float, $hostilityType: HostilityType) {
	reportData {
		report(code: $code) {
			events(
				fightIDs: $fightIDs
				startTime: $startTime
				endTime: $endTime
				hostilityType: $hostilityType
				translate: true
				includeResources: true
				useAbilityIDs: false
				limit: ${EVENTS_PAGE_LIMIT}
			) {
				data
				nextPageTimestamp
			}
		}
	}
}`

interface EventsQueryResult {
	reportData?: {
		report?: {
			events?: {
				data?: FflogsEvent[] | null
				nextPageTimestamp?: number | null
			} | null
		} | null
	} | null
}

type Hostility = 'Friendlies' | 'Enemies'

async function fetchEventsFor(
	code: string,
	fight: Fight,
	hostilityType: Hostility,
	cache: Cache | undefined,
): Promise<FflogsEvent[]> {
	const events: FflogsEvent[] = []
	let startTime: number = fight.start_time

	while (true) {
		const data = await queryFflogs<EventsQueryResult>(
			EVENTS_QUERY,
			{code, fightIDs: [fight.id], startTime, endTime: fight.end_time, hostilityType},
			cache,
		)
		const page = data.reportData?.report?.events
		if (page == null) {
			throw new Errors.ReportProcessingError()
		}

		const pageEvents = page.data ?? []
		events.push(...pageEvents)

		const next = page.nextPageTimestamp
		if (next == null || pageEvents.length === 0 || next <= startTime || next >= fight.end_time) {
			break
		}
		startTime = next
	}

	return events
}

/**
 * Merge two timestamp-ordered event lists. Events that are returned for both
 * sides (such as targetability or limit break updates) are only kept once.
 */
export function mergeEventLists(friendlies: FflogsEvent[], enemies: FflogsEvent[]): FflogsEvent[] {
	const merged: FflogsEvent[] = []
	let f = 0
	let e = 0
	while (f < friendlies.length || e < enemies.length) {
		const takeFriendly = e >= enemies.length
			|| (f < friendlies.length && friendlies[f].timestamp <= enemies[e].timestamp)
		merged.push(takeFriendly ? friendlies[f++] : enemies[e++])
	}

	// Drop exact duplicates that share a timestamp.
	const result: FflogsEvent[] = []
	let bucketTimestamp: number | undefined
	let bucket = new Set<string>()
	for (const event of merged) {
		if (event.timestamp !== bucketTimestamp) {
			bucketTimestamp = event.timestamp
			bucket = new Set()
		}
		const key = JSON.stringify(event)
		if (bucket.has(key)) { continue }
		bucket.add(key)
		result.push(event)
	}
	return result
}

// Helper for pagination and suchforth
export async function getFflogsEvents(
	report: Report,
	fight: Fight,
) {
	// Grab the cache storage we'll be using for requests.
	let cache: Cache | undefined
	try {
		cache = await getCache(report.code)
	} catch (error) {
		Sentry.captureException(error)
		cache = undefined
	}

	// The v2 API returns events for one side at a time, unlike v1's report/events.
	const [friendlies, enemies] = await Promise.all([
		fetchEventsFor(report.code, fight, 'Friendlies', cache),
		fetchEventsFor(report.code, fight, 'Enemies', cache),
	])

	return mergeEventLists(friendlies, enemies)
}

export async function getCache(code: Report['code']): Promise<Cache | undefined> {
	// This is currently bucketing an entire report at a time. Keep an eye on behavior,
	// it's relatively easy to tweak this key to increase/decrease bucket size.
	// NOTE: Decreasing size of bucket will require splitting reports into their
	// own bucket, which will in turn require more nuanced bucket deletion logic.
	const key = code

	// Grab all the current cache names, as well as the cache we actually want
	const [keys, cache] = await Promise.all([
		window.caches.keys(),
		window.caches.open(key),
	])

	// Delete any caches that aren't the one we requested.
	for (const cacheKey of keys) {
		if (cacheKey === key) {
			continue
		}

		window.caches.delete(cacheKey)
	}

	return cache
}
