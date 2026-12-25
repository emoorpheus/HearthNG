import {Component, h, type ComponentType} from 'preact';

function same (a: unknown, b: unknown): boolean {
	return a === b ? a !== 0 || 1 / (a as number) === 1 / (b as number) : a !== a && b !== b;
}

function shallowEqual (a: Record<string, unknown>, b: Record<string, unknown>): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	const aKeys = Object.keys(a);
	const bKeys = Object.keys(b);
	if (aKeys.length !== bKeys.length) return false;
	for (let i = 0; i < aKeys.length; i++) {
		const k = aKeys[i];
		if (!Object.prototype.hasOwnProperty.call(b, k) || !same(a[k], b[k])) return false;
	}
	return true;
}

export function memo<P extends object> (Comp: ComponentType<P>): ComponentType<P> {
	class Memo extends Component<P> {
		shouldComponentUpdate (nextProps: P): boolean {
			return !shallowEqual(this.props as Record<string, unknown>, nextProps as Record<string, unknown>);
		}
		render () {
			return h(Comp, this.props);
		}
	}
	(Memo as ComponentType<P>).displayName = 'memo(' + (Comp.displayName || Comp.name || 'component') + ')';
	return Memo;
}
