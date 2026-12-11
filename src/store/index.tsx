import {configure} from 'mobx'
import {createContext, ReactNode} from 'react'
import {fflogsAuthStore} from './fflogsAuth'
import {globalErrorStore} from './globalError'
import {i18nStore} from './i18n'
import {settingsStore} from './settings'
import {sidebarStore} from './sidebar'
import {configureStorage} from './storage'

configure({
	enforceActions: 'observed',
})

export const stores = {
	fflogsAuthStore,
	globalErrorStore,
	i18nStore,
	settingsStore,
	sidebarStore,
}

configureStorage({
	fflogsAuthStore,
	i18nStore,
	settingsStore,
})

// The v1 API key setting was replaced by signing in to FF Logs - drop any key
// an earlier version saved.
localStorage.removeItem('fflogsApiKeyStore')

export const StoreContext = createContext(stores)

export const StoreProvider = ({children}: {children: ReactNode}) => (
	<StoreContext.Provider value={stores}>
		{children}
	</StoreContext.Provider>
)
