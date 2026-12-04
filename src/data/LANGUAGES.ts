import {StrictDropdownItemProps} from 'semantic-ui-react'
import {GameEdition} from './EDITIONS'

interface LanguageData {
	enable: boolean
	gameEdition: GameEdition
	/**
	 * Language code used by XIVAPI for game data in this language. Languages
	 * without a value cannot be selected as a game language.
	 */
	xivapiLanguage?: string
	menu: StrictDropdownItemProps
}

export enum Language {
	ENGLISH = 'en',
	JAPANESE = 'ja',
	FRENCH = 'fr',
	GERMAN = 'de',
	KOREAN = 'ko',
	CHINESE = 'zh',
	TRADITIONAL_CHINESE = 'zh-TW',
}

export const LANGUAGES: Record<Language, LanguageData> = {
	[Language.ENGLISH]: {
		menu: {
			text: 'English',
			flag: 'gb',
		},
		enable: true,
		gameEdition: GameEdition.GLOBAL,
		xivapiLanguage: 'en',
	},
	[Language.JAPANESE]: {
		menu: {
			text: '日本語',
			flag: 'jp',
		},
		enable: true,
		gameEdition: GameEdition.GLOBAL,
		xivapiLanguage: 'ja',
	},
	[Language.FRENCH]: {
		menu: {
			text: 'Français',
			flag: 'fr',
		},
		enable: true,
		gameEdition: GameEdition.GLOBAL,
		xivapiLanguage: 'fr',
	},
	[Language.GERMAN]: {
		menu: {
			text: 'Deutsch',
			flag: 'de',
		},
		enable: true,
		gameEdition: GameEdition.GLOBAL,
		xivapiLanguage: 'de',
	},
	[Language.KOREAN]: {
		menu: {
			text: '한국어',
			flag: 'kr',
		},
		enable: true,
		gameEdition: GameEdition.KOREAN,
		xivapiLanguage: 'ko',
	},
	[Language.CHINESE]: {
		menu: {
			text: '简体中文',
			flag: 'cn',
		},
		enable: true,
		gameEdition: GameEdition.CHINESE,
		xivapiLanguage: 'chs',
	},
	[Language.TRADITIONAL_CHINESE]: {
		menu: {
			text: '繁體中文',
			flag: 'tw',
		},
		enable: true,
		gameEdition: GameEdition.TAIWAN,
		xivapiLanguage: 'tc',
	},
}

export const DEFAULT_LANGUAGE = Language.ENGLISH
