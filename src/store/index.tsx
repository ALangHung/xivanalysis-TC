import {configure} from 'mobx'
import {createContext, ReactNode} from 'react'
import {fflogsApiKeyStore} from './fflogsApiKey'
import {globalErrorStore} from './globalError'
import {i18nStore} from './i18n'
import {settingsStore} from './settings'
import {sidebarStore} from './sidebar'
import {configureStorage} from './storage'

configure({
	enforceActions: 'observed',
})

export const stores = {
	fflogsApiKeyStore,
	globalErrorStore,
	i18nStore,
	settingsStore,
	sidebarStore,
}

configureStorage({
	fflogsApiKeyStore,
	i18nStore,
	settingsStore,
})

export const StoreContext = createContext(stores)

export const StoreProvider = ({children}: {children: ReactNode}) => (
	<StoreContext.Provider value={stores}>
		{children}
	</StoreContext.Provider>
)
