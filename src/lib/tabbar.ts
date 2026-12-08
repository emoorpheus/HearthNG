// Tab bar scroll and edge-visibility calculations for Settings (src/screens/Settings.tsx).

export interface TabSpan {
	left: number;
	width: number;
}

export type TabVisibility = 'whole' | 'partial' | 'hidden';

/** Horizontal shift (px) so `activeIndex` sits wholly within `room` px without unnecessary jumps. */
export function computeTabShift (spans: readonly TabSpan[], activeIndex: number, room: number, currentShift: number): number {
	if (!spans.length || room <= 0) return 0;
	const idx = Math.max(0, Math.min(spans.length - 1, activeIndex));
	const last = spans[spans.length - 1];
	const max = Math.max(0, last.left + last.width - room);
	const cur = spans[idx];
	const l = cur.left;
	const r = l + cur.width;
	let next = Math.max(0, Math.min(max, currentShift));
	if (idx === 0 || r <= room) next = 0;
	else if (l < next) next = l;
	else if (r > next + room) next = r - room;
	return Math.max(0, Math.min(max, next));
}

/** Classifies each tab against [shift, shift + room] so partially clipped edge tabs remain visible as peeks instead of vanishing. */
export function tabVisibilities (spans: readonly TabSpan[], shift: number, room: number): TabVisibility[] {
	return spans.map(({left, width}) => {
		const right = left + width;
		if (left >= shift - 1 && right <= shift + room + 1) return 'whole';
		if (right > shift + 1 && left < shift + room - 1) return 'partial';
		return 'hidden';
	});
}
