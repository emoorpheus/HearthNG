import {useLayoutEffect, useRef} from 'preact/hooks';
import {useClock} from '../hooks/useClock';
import {dateFontPx, formatDate, timeParts, weatherFontPx, type TimeFormat} from '../lib/clock';
import type {ClockConfig} from '../lib/storage';
import {colorInfo, inkIsDark, validInk} from '../lib/clockcolor';
import {CLOCK_FONT_IDS, fontFamily, nearestWeight} from '../lib/clockfont';
import type {WeatherView} from '../lib/weather';
import {RangeGlyph, WeatherGlyph} from './Glyph';
import {varScope} from '../lib/cssvars';
import {memo} from '../lib/memo';

/** The clock: the time (with a small AM/PM beside it in 12-hour mode) and the date.
 *  Size, thickness, colour, position and what is shown all come from the settings. */
export const Clock = memo(function Clock ({now, paused, format, config, weather}: {now?: Date; paused?: boolean; format: TimeFormat; config: ClockConfig; weather?: WeatherView | null}) {
	const ref = useRef<HTMLDivElement>(null);
	const ticked = useClock(!!now || !!paused);
	const current = now || ticked;
	const {time, period} = timeParts(current, format);
	const size = config.size;
	const info = colorInfo(config.color);
	const ink = validInk(config.ink);          // P100: a theme's own ink wins over the colour choice
	const vars: Record<string, string | undefined> = {};
	const style: Record<string, string> = {top: `${config.top}%`, left: `${config.left}%`, fontFamily: fontFamily(config.font)};
	if (ink) style.color = ink;
	else if (info.color) style.color = info.color;          // 'Follow theme': no colour set, the text keeps the theme's own
	if (config.shadow) {
		// strength 50% = the standard slight shadow (40% black, 8 px blur); the blur grows a little with the strength
		const a = (config.shadowStrength * 0.008).toFixed(2);
		const blur = Math.round(4 + config.shadowStrength * 0.08);
		vars['--clock-shadow'] = `0 2px ${blur}px rgba(0, 0, 0, ${a})`;
		vars['--clock-drop'] = `drop-shadow(0 2px ${blur}px rgba(0, 0, 0, ${a}))`;
	}
	const dark = ink ? inkIsDark(ink) : info.dark;
	// R1: a soft gradient behind the widget (black behind light text, white behind dark text); static, no blur
	const scrimTone = dark ? '255, 255, 255' : '0, 0, 0';
	const scrimA = config.scrim / 200;          // F1: 100 % = 0.5 opacity (the earlier maximum was 60 % opacity at the old 60; now 100 = old 50)
	const scrimBg = config.scrim > 0 ? `radial-gradient(ellipse at center, rgba(${scrimTone}, ${scrimA.toFixed(3)}) 0%, rgba(${scrimTone}, ${(scrimA * 0.6).toFixed(3)}) 35%, rgba(${scrimTone}, 0) 70%)` : '';
	// p54p: the date and weather lines have their own font, size and thickness; 'same' / 0 = the clock's font and the size that follows the clock
	const sideStyle = (font: string, px: number, autoPx: number, weight: number, top: number): Record<string, string> => {
		const own = font !== 'same' && CLOCK_FONT_IDS.indexOf(font) !== -1;
		const st: Record<string, string> = {fontSize: `${px > 0 ? px : autoPx}px`, marginTop: `${top}px`, fontWeight: String(nearestWeight(own ? font : config.font, weight === 0 ? config.weight : weight))};
		if (own) st.fontFamily = fontFamily(font);
		return st;
	};
	const scope = varScope('clock', vars);
	for (const k in scope.obj) style[k] = scope.obj[k];
	if (config.opacity < 100) style.opacity = String(config.opacity / 100);
	const classes = [scope.cls, 'clock', dark && 'clock--dark', !config.shadow && 'clock--noshadow', config.align === 'left' && 'clock--left', config.align === 'right' && 'clock--right'].filter(Boolean).join(' ');
	const dateText = config.showDate ? formatDate(current, config.dateFormat) : '';
	const weatherKey = weather ? `${weather.icon}|${weather.city || ''}|${weather.main}|${weather.high || ''}|${weather.low || ''}` : '';
	// p9: centre/right-align with a whole-pixel margin instead of CSS translateX(-50%), so OLED shift and WidgetPreview scale stay crisp
	useLayoutEffect(() => {
		const fit = () => {
			const el = ref.current;
			if (!el) return;
			const w = el.offsetWidth;
			el.style.marginLeft = config.align === 'left' ? '' : config.align === 'right' ? `${-w}px` : `${-Math.round(w / 2)}px`;
		};
		fit();
		let alive = true;
		const fonts = (document as {fonts?: {ready?: Promise<unknown>}}).fonts;
		if (fonts && fonts.ready) fonts.ready.then(() => { if (alive) fit(); });
		return () => { alive = false; };
	}, [time, period, config.showPeriod, config.align, config.size, config.font, config.weight, dateText, config.dateFont, config.dateSize, config.dateWeight, weatherKey, config.weatherFont, config.weatherSize, config.weatherWeight]);
	return (
		<div ref={ref} class={classes} style={style}>
			{scrimBg && <div class="clock__scrim" style={{background: scrimBg}} />}
			<div class="clock__time" style={{fontSize: `${size}px`, fontWeight: nearestWeight(config.font, config.weight), letterSpacing: `${(size * 0.045).toFixed(1)}px`}}>
				{time}
				{period && config.showPeriod && (
					<span class="clock__period" style={{fontSize: `${Math.round(size * 0.27)}px`, marginLeft: `${Math.round(size * 0.12)}px`}}>{period}</span>
				)}
			</div>
			{config.showDate && (
				<div class="clock__date" style={sideStyle(config.dateFont, config.dateSize, dateFontPx(size), config.dateWeight, Math.round(size * 0.16))}>{dateText}</div>
			)}
			{weather && (
				<div class="clock__weather" style={sideStyle(config.weatherFont, config.weatherSize, weatherFontPx(size), config.weatherWeight, Math.round(size * 0.1))}>
					<WeatherGlyph icon={weather.icon} />
					<span>{weather.city ? weather.city + '  ·  ' : ''}{weather.main}{weather.high ? '  ·  ' : ''}</span>
					{weather.high && <RangeGlyph kind="high" />}
					{weather.high && <span>{weather.high}</span>}
					{weather.low && <RangeGlyph kind="low" />}
					{weather.low && <span>{weather.low}</span>}
				</div>
			)}
		</div>
	);
});
