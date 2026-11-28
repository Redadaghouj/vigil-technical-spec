import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ARCHITECTURE_SECTIONS } from '../data/architecture';
import { CONNECTIONS, OVERVIEW_CONNECTIONS, TOPICS } from '../data/architectureTopics';
import { cameraFor, cardsOverlap, layoutAtlas, routeAtlasLinks } from '../utils/atlasLayout';
import AtlasTopic from './AtlasTopic';

const SECTIONS = new Map(ARCHITECTURE_SECTIONS.map(section => [
	section.id,
	section
]));
const WALKTHROUGH =
[
	['Deployment and security', ['overview', 'startup', 'deployment', 'vault']],
	['Ingestion and evaluation', ['telemetry', 'databases', 'delivery']],
	[
	   'Dashboard and analysis',
	   ['alert-connection', 'ai', 'offline-navigation', 'decisions']
	]
];
const CAPTIONS =
{
	overview: 'Vigil services',
	deployment: 'Caddy · WAF',
	vault: 'Vault agents',
	startup: 'Compose dependencies',
	telemetry: 'OTLP · Collector',
	delivery: 'Rules · notifications',
	databases: 'ClickHouse · PostgreSQL',
	'alert-connection': 'WebSocket · dashboard',
	'offline-navigation': 'Service worker',
	ai: 'FastAPI · Ollama',
	decisions: 'Retries · recovery'
};
const NARROW_ATLAS_WIDTH = 760;
const CLOSED_SIZE = { width: 196, height: 70 };
const MIN_SCALE = 0.025;
const MAX_SCALE = 3;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

function zoomAt(camera, factor, x, y)
{
	const scale = clamp(camera.scale * factor, Math.min(MIN_SCALE, camera.scale), Math.max(MAX_SCALE, camera.scale));
	return {
		mode: 'manual',
		scale,
		x: x - (x - camera.x) * scale / camera.scale,
		y: y - (y - camera.y) * scale / camera.scale
	};
}

function snapNode(raw, rect, others, scale)
{
	let x = raw.x;
	let y = raw.y;
	let dx = 12 / scale;
	let dy = 12 / scale;
	for (const other of others)
	{
		for (const target of [
		   other.x,
		   other.x + other.width + 24,
		   other.x - rect.width - 24
		])
		{
			if (Math.abs(raw.x - target) >= dx) continue;
			dx = Math.abs(raw.x - target);
			x = target;
		}
		for (const target of [
		   other.y,
		   other.y + other.height + 24,
		   other.y - rect.height - 24
		])
		{
			if (Math.abs(raw.y - target) >= dy) continue;
			dy = Math.abs(raw.y - target);
			y = target;
		}
	}
	return { x, y };
}

export default function SystemAtlas({ target, onNavigate, onExitFullscreen })
{
	const initial = SECTIONS.has(target?.id) ? target.id : null;
	const [expanded, setExpanded] = useState(() => initial ? [initial] : []);
	const [
	   view,
	   setView
	] = useState(() => initial ? {
	   mode: 'focus',
	   id: initial
	} : {
	   mode: 'fit'
	});
	const [handledTarget, setHandledTarget] = useState(target);
	const [hovered, setHovered] = useState(null);
	const [focused, setFocused] = useState(null);
	const [showAllLinks, setShowAllLinks] = useState(false);
	const [sizes, setSizes] = useState({});
	const [offsets, setOffsets] = useState({});
	const [draggingId, setDraggingId] = useState(null);
	const [viewport, setViewport] = useState({ width: 1024, height: 560 });
	const viewportRef = useRef(null);
	const gesture = useRef(null);
	const suppressClick = useRef(false);
	const uid = useId();

	function openTopic(id)
	{
		setExpanded(current => current.includes(id) ? current : [...current, id]);
		setView({ mode: 'focus', id });
	}

	// Search and cross-references are new navigation requests, including
	// repeated jumps to the same topic after it has been collapsed.
	if (target !== handledTarget)
	{
		setHandledTarget(target);
		if (initial) openTopic(initial);
	}

	const rects = useMemo(() =>
	{
		const dimensions = Object.fromEntries(Object.keys(TOPICS).map(id => [
		   id,
		   sizes[id] || CLOSED_SIZE
		]));
		return layoutAtlas(dimensions, offsets, viewport.width < NARROW_ATLAS_WIDTH, draggingId);
	}, [sizes, offsets, viewport.width, draggingId]);
	const edges = useMemo(() => routeAtlasLinks(rects, CONNECTIONS), [rects]);
	const camera = cameraFor(view, rects, viewport);
	const active = hovered || focused || (view.mode === 'focus' ? view.id : null);
	const cameraRef = useRef(camera);
	useLayoutEffect(() =>
	{
		cameraRef.current = camera;
	}, [camera]);

	useLayoutEffect(() =>
	{
		const el = viewportRef.current;
		const cards = [...el.querySelectorAll('[data-atlas-node]')];
		const measure = entries =>
		{
			const updates = {};
			for (const { target: element } of entries)
			{
				if (element === el)
				{
					const { clientWidth: width, clientHeight: height } = el;
					if (width && height) setViewport({ width, height });
					continue;
				}
				updates[element.dataset.atlasNode] =
				{
				   width: element.offsetWidth,
				   height: element.offsetHeight
				};
			}
			if (Object.keys(updates).length) setSizes(current => ({
			   ...current,
			   ...updates
			}));
		};
		const observer = new ResizeObserver(measure);
		for (const element of [
		   el,
		   ...cards
		]) observer.observe(element, {
		   box: 'border-box'
		});
		measure([el, ...cards].map(element => ({ target: element })));
		return () => observer.disconnect();
	}, []);

	useEffect(() =>
	{
		const el = viewportRef.current;
		function wheel(event)
		{
			event.preventDefault();
			const bounds = el.getBoundingClientRect();
			const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientHeight : 1);
			setView(current => zoomAt(current.mode === 'manual' ? current : cameraRef.current, Math.exp(-delta * 0.0015), event.clientX - bounds.left, event.clientY - bounds.top));
		}
		el.addEventListener('wheel', wheel, { passive: false });
		return () => el.removeEventListener('wheel', wheel);
	}, []);

	function toggleTopic(id)
	{
		if (!expanded.includes(id)) return openTopic(id);
		setExpanded(current => current.filter(other => other !== id));
		setView({ mode: 'fit' });
	}

	function collapseAll()
	{
		setExpanded([]);
		setView({ mode: 'fit' });
	}

	function zoom(factor)
	{
		setView(zoomAt(camera, factor, viewport.width / 2, viewport.height / 2));
	}

	function beginPointer(event)
	{
		if (event.button !== 0 || !event.isPrimary) return;
		suppressClick.current = false;
		const heading = event.target.closest('.atlas-node-heading');
		if (!heading && event.target.closest('button, a, summary, input, select, pre')) return;
		const id = heading?.closest('[data-atlas-node]').dataset.atlasNode;
		const base = id ? layoutAtlas(rects, {}, viewport.width < NARROW_ATLAS_WIDTH)[id] : null;
		gesture.current =
		{
			id,
			pointer: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			offset: base ? { x: rects[id].x - base.x, y: rects[id].y - base.y } : null,
			rect: rects[id],
			camera,
			moved: false
		};
		(heading || event.currentTarget).setPointerCapture(event.pointerId);
	}

	function movePointer(event)
	{
		const drag = gesture.current;
		if (drag?.pointer !== event.pointerId) return;
		const dx = event.clientX - drag.x;
		const dy = event.clientY - drag.y;
		if (!drag.moved && Math.hypot(dx, dy) < 5) return;
		drag.moved = true;
		if (drag.id)
		{
			setDraggingId(drag.id);
			setView({ ...drag.camera, mode: 'manual' });
			setOffsets(current => ({
				...current,
				[drag.id]: {
				   x: drag.offset.x + dx / drag.camera.scale,
				   y: drag.offset.y + dy / drag.camera.scale
				}
			}));
		}
		else setView({
		   ...drag.camera,
		   mode: 'manual',
		   x: drag.camera.x + dx,
		   y: drag.camera.y + dy
		});
	}

	function endPointer(event)
	{
		const drag = gesture.current;
		if (drag?.pointer !== event.pointerId) return;
		gesture.current = null;
		if (!drag.id || !drag.moved) return;
		suppressClick.current = true;
		setDraggingId(null);
		const others = Object.keys(rects).filter(id => id !== drag.id).map(id => rects[id]);
		const snapped = snapNode(rects[drag.id], drag.rect, others, camera.scale);
		const overlaps = others.some(rect => cardsOverlap({
		   ...drag.rect,
		   ...snapped
		}, rect));
		const offset = overlaps ? drag.offset : {
		   x: drag.offset.x + snapped.x - drag.rect.x,
		   y: drag.offset.y + snapped.y - drag.rect.y
		};
		setOffsets(current => ({ ...current, [drag.id]: offset }));
	}

	function keepFocusInView(event)
	{
		if (event.target === event.currentTarget || !event.target.matches(':focus-visible')) return;
		const element = event.target.getBoundingClientRect();
		const frame = event.currentTarget.getBoundingClientRect();
		const margin = 12;
		const x = Math.max(frame.left + margin - element.left, Math.min(0, frame.right - margin - element.right));
		const y = Math.max(frame.top + margin - element.top, Math.min(0, frame.bottom - margin - element.bottom));
		if (x || y) setView({
		   ...camera,
		   mode: 'manual',
		   x: camera.x + x,
		   y: camera.y + y
		});
	}

	function keyDown(event)
	{
		if (event.defaultPrevented || event.target.matches('select')) return;
		if (event.key === 'Escape' && expanded.length)
		{
			event.preventDefault();
			const id = event.target.closest('[data-atlas-node]')?.dataset.atlasNode;
			if (event.shiftKey)
			{
				viewportRef.current.focus({ preventScroll: true });
				collapseAll();
			}
			else
			{
				const closing = expanded.includes(id) ? id : expanded.at(-1);
				viewportRef.current.querySelector('[data-atlas-node="' + closing + '"] button').focus({
				   preventScroll: true
				});
				toggleTopic(closing);
			}
			return;
		}
		if (event.target !== viewportRef.current) return;
		const pan =
		{
			ArrowLeft: [90, 0],
			ArrowRight: [-90, 0],
			ArrowUp: [0, 90],
			ArrowDown: [0, -90]
		}[event.key];
		if (pan)
		{
			event.preventDefault();
			setView({
			   ...camera,
			   mode: 'manual',
			   x: camera.x + pan[0],
			   y: camera.y + pan[1]
			});
		}
	}

	return <figure className="system-atlas" onKeyDown={keyDown}>
		<nav className="atlas-navigation" aria-label="System atlas controls">
			<select aria-label="Locate a component" value="" onChange={event => openTopic(event.target.value)}>
				<option value="" disabled>Locate a component…</option>
				{WALKTHROUGH.map(([label, topics]) => <optgroup key={label} label={label}>
					{topics.map(id => <option key={id} value={id}>{TOPICS[id][0]}</option>)}
				</optgroup>)}
			</select>
			<div className="atlas-view-controls">
				{onExitFullscreen && <button type="button" autoFocus className="atlas-exit" aria-label="Exit full screen" onClick={onExitFullscreen} />}
				<button type="button" onClick={() => zoom(1 / 1.3)} aria-label="Zoom out">−</button>
				<output aria-label="Zoom level">{Math.round(camera.scale * 100)}%</output>
				<button type="button" onClick={() => zoom(1.3)} aria-label="Zoom in">+</button>
				<button type="button" onClick={() => setView({
				   mode: 'fit'
				})}>Fit atlas</button>
				<button type="button" aria-pressed={showAllLinks} onClick={() => setShowAllLinks(current => !current)}>All links</button>
				<button type="button" disabled={!expanded.length} onClick={collapseAll}>Collapse all</button>
			</div>
		</nav>
		<div ref={viewportRef} className="atlas-viewport" role="region" tabIndex={0} aria-label="Architecture overview" aria-describedby={uid} onFocusCapture={keepFocusInView}
			onPointerDown={beginPointer} onPointerMove={movePointer} onPointerUp={endPointer} onPointerCancel={endPointer}>
			<div className="atlas-world" style={{
			   transform: 'translate(' + camera.x + 'px,' + camera.y + 'px) scale(' + camera.scale + ')'
			}}>
				<svg className="atlas-edges" data-show-all={showAllLinks} aria-hidden="true">
					{edges.map(({ from, to, d, label, reason }) =>
					{
						const key = from + '/' + to;
						const overview = OVERVIEW_CONNECTIONS.has(key);
						const highlighted = active === from || active === to;
						return <path key={key} data-from={from} data-to={to} data-overview={overview}
							className={highlighted ? 'is-active' : ''} d={d}><title>{TOPICS[from][0]} ↔ {TOPICS[to][0]} · {label}. {reason}</title></path>;
					})}
				</svg>
				{Object.entries(TOPICS).map(([id, [label]]) =>
				{
					const open = expanded.includes(id);
					const { x, y } = rects[id];
					const detailId = uid + '-' + id;
					return <article key={id} data-atlas-node={id} className={'atlas-canvas-node' + (open ? ' is-expanded' : '') + (draggingId === id ? ' is-dragging' : '')}
						style={{ transform: 'translate(' + x + 'px,' + y + 'px)' }}
						onPointerEnter={event => event.pointerType !== 'touch' && setHovered(id)} onPointerLeave={() => setHovered(null)}>
						<button type="button" className="atlas-node-heading" aria-label={(open ? 'Collapse ' : 'Expand ') + label} aria-expanded={open} aria-controls={detailId}
							onFocus={event => setFocused(event.target.matches(':focus-visible') ? id : null)}
							onBlur={() => setFocused(null)}
							onClick={event =>
							{
								if (event.detail && suppressClick.current) return;
								toggleTopic(id);
							}}>
							<span><strong>{label}</strong><small>{CAPTIONS[id]}</small></span>
							<span className="atlas-indicator" aria-hidden="true">{open ? '−' : '+'}</span>
						</button>
						<div id={detailId} hidden={!open}>{open && <AtlasTopic section={SECTIONS.get(id)} onOpen={openTopic} onNavigate={onNavigate} />}</div>
					</article>;
				})}
			</div>
		</div>
		<figcaption className="atlas-detail" id={uid}>Open a component to view its diagram. Hover or focus it to trace its links. Drag to arrange cards, use arrow keys to pan, and scroll to zoom.</figcaption>
	</figure>;
}
