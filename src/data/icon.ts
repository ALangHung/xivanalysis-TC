import {XIVAPI_BASE_URL} from './xivapi'

export function iconUrl(icon: number): string {
	const group = Math.floor(icon / 1000) * 1000
	const gamePath = `ui/icon/${group.toString(10).padStart(6, '0')}/${icon.toString(10).padStart(6, '0')}_hr1.tex`
	return `${XIVAPI_BASE_URL}/asset?path=${gamePath}&format=png`
}
