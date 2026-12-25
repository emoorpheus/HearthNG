// "Set Hearth as the TV's Home app": Hearth's id goes into the TV's own Home app setting, so the Home button opens it
// directly. See homeappcmd.ts for how it works, and src/homeapp/README.md for the limits and how to undo it over SSH.
//
// The setting is read and changed through the Homebrew Channel's root shell: settingsservice answers an app's own Luna
// call for it with "Access denied" (webOS 4.5), so this needs a rooted TV.

import {exec} from './apps';
import {APP_ID} from '../config/constants';
import {loadHelper} from './helpertext';
import {appExists} from './launch';
import {log} from './log';
import {isWebOS} from './luna';
import {LG_HOME_ID, writeHomeSetting} from './system';
import {
	FULL_HOME_ID, READ_PARAMS, REMOVE_GUARD_COMMAND, SAVED_COMMAND, SETTINGS_SERVICE, appStatusCommand, guardSteps, homeAppMessage, isAppId,
	parseHomeSetting, parseSaved, saysNotInstalled, type HomeAppResult
} from './homeappcmd';
import {t as tt} from '../i18n';

export type {HomeAppResult};
export {homeAppMessage};

const READ_COMMAND = `luna-send -n 1 -f ${SETTINGS_SERVICE}/getSystemSettings '${JSON.stringify(READ_PARAMS)}'`;

/** The app the Home button opens: its id, '' when this TV has no such setting, null when it could not be read. */
export function readHomeApp (): Promise<string | null> {
	if (!isWebOS()) return Promise.resolve(null);
	return exec(READ_COMMAND, 6000).then(parseHomeSetting).catch(() => null);
}

/** Sets the Home app, and reads it back. Resolves true once the TV names it. */
function writeHomeApp (appId: string): Promise<boolean> {
	return writeHomeSetting(appId)
		.then(() => readHomeApp())
		.then((now) => now === appId, () => false);
}

/** LG's own Home on this TV, for when the value from before is not known: the full-screen overlay on webOS 4.x, else LG Home. */
function stockHome (): Promise<string> {
	return appExists(FULL_HOME_ID).then((full) => (full ? FULL_HOME_ID : LG_HOME_ID));
}

/** `app`, or LG's own Home when the TV says `app` is not installed. HearthNG §10: the start-up script of Hearth's P0.x
 *  packages (80-boot-hearth) made tld.my.customlauncher the Home app at every start; kept as "the app before" and put
 *  back after Hearth was uninstalled, the Home button would name an app that is gone. An app that cannot be checked is
 *  kept. */
function installedOrStock (app: string): Promise<string> {
	if (app === LG_HOME_ID || app === FULL_HOME_ID) return Promise.resolve(app);
	return exec(appStatusCommand(app), 5000).then(saysNotInstalled, () => false).then((missing) => {
		if (!missing) return app;
		log(`Home app: ${app} is not installed, so LG's own Home is used instead`);
		return stockHome();
	});
}

/** The value a start-up check on the TV has kept, or ''. */
function savedOnTv (): Promise<string> {
	return exec(SAVED_COMMAND, 5000).then(parseSaved).catch(() => '');
}

/** The start-up check that puts `previous` back if Hearth is uninstalled (a failure is only logged: the method itself works). */
function installGuard (previous: string): Promise<void> {
	return loadHelper('homeapp/guard.sh').then((guardSh) => {
		const steps = guardSteps(guardSh, previous);
		const run = (i: number): Promise<void> => (i >= steps.length ? Promise.resolve()
			: exec(steps[i].command, 6000).then(() => run(i + 1)));
		return run(0).catch((error: Error) => {
			log(`Home app: the start-up check could not be written: ${error && error.message ? error.message : 'no answer'}`);
			exec(REMOVE_GUARD_COMMAND, 5000).catch(() => undefined);
		});
	}, (error: Error) => {
		log(`Home app: the start-up check could not be loaded: ${error && error.message ? error.message : 'no answer'}`);
	});
}

export interface HomeAppOutcome {
	result: HomeAppResult;
	/** applied: the app that was the Home app before; otherwise what went wrong */
	detail: string;
}

/** Makes Hearth the Home app. The app that was there before is the outcome's detail, to be kept for switching it off. */
export function setHearthAsHome (): Promise<HomeAppOutcome> {
	if (!isWebOS()) return Promise.resolve({result: 'failed', detail: tt('homeapp.notRunningOnATv')});
	return readHomeApp().then((current): HomeAppOutcome | Promise<HomeAppOutcome> => {
		if (current === '') return {result: 'unsupported', detail: ''};
		if (current === null) return {result: 'failed', detail: tt('homeapp.theTvDidNotAnswer')};
		// already Hearth (set by hand, or Hearth's settings were cleared): what was there before is not known here
		const before = current !== APP_ID ? Promise.resolve(current) : savedOnTv().then((saved) => saved || stockHome());
		return before.then(installedOrStock).then((previous) => writeHomeApp(APP_ID).then((ok) => {
			if (!ok) return {result: 'refused', detail: ''} as HomeAppOutcome;
			log(`Home app: set to ${APP_ID} (was ${previous})`);
			return installGuard(previous).then((): HomeAppOutcome => ({result: 'applied', detail: previous}));
		}));
	});
}

/** Switches it off: the Home button gets `previous` back (or, when that is not known, LG's own Home). If the setting no
 *  longer names Hearth, it is left as it is. Either way the start-up check is removed. */
export function restoreHomeApp (previous: string): Promise<HomeAppOutcome> {
	if (!isWebOS()) return Promise.resolve({result: 'failed', detail: tt('homeapp.notRunningOnATv')});
	return readHomeApp().then((current): HomeAppOutcome | Promise<HomeAppOutcome> => {
		if (current === null) return {result: 'failed', detail: tt('homeapp.theTvDidNotAnswer')};
		const removeGuard = () => exec(REMOVE_GUARD_COMMAND, 5000).catch(() => '');
		if (current !== APP_ID) return removeGuard().then((): HomeAppOutcome => ({result: 'restored', detail: current}));
		const target = isAppId(previous) && previous !== APP_ID ? Promise.resolve(previous) : savedOnTv().then((saved) => saved || stockHome());
		return target.then(installedOrStock).then((app) => writeHomeApp(app).then((ok): HomeAppOutcome | Promise<HomeAppOutcome> => {
			if (!ok) return {result: 'refused', detail: ''};
			log(`Home app: set back to ${app}`);
			return removeGuard().then((): HomeAppOutcome => ({result: 'restored', detail: app}));
		}));
	});
}
