// Neighbouring cells reserve the measured width and height of open diagrams.
const ROWS =
[
	['overview', 'startup', 'vault', null, 'offline-navigation'],
	['deployment', 'telemetry', 'databases', 'delivery', 'alert-connection'],
	[null, null, 'decisions', 'ai']
];
const NARROW_ROWS =
[
	['overview', 'startup'],
	['deployment', 'vault'],
	['telemetry'],
	['databases', 'decisions'],
	['delivery', 'ai'],
	['alert-connection', 'offline-navigation']
];

const LINK_CLEARANCE = 16;

export function cameraFor(view, rects, viewport)
{
	if (view.mode === 'manual') return view;
	const focus = rects[view.id];
	const boxes = focus ? [focus] : Object.values(rects);
	const padding = focus ? 0 : LINK_CLEARANCE;
	const left = Math.min(...boxes.map(box => box.x)) - padding;
	const top = Math.min(...boxes.map(box => box.y)) - padding;
	const right = Math.max(...boxes.map(box => box.x + box.width)) + padding;
	const bottom = Math.max(...boxes.map(box => box.y + box.height)) + padding;
	const inset = Math.min(12, viewport.width / 4, viewport.height / 4);
	const scale = Math.min((viewport.width - 2 * inset) / (right - left), (viewport.height - 2 * inset) / (bottom - top));
	return {
		x: viewport.width / 2 - (left + right) / 2 * scale,
		y: viewport.height / 2 - (top + bottom) / 2 * scale,
		scale
	};
}

export function cardsOverlap(a, b)
{
	return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function layoutAtlas(sizes, offsets, narrow, draggedId)
{
	const rows = narrow ? NARROW_ROWS : ROWS;
	const columnWidths = rows[0].map((_, col) => Math.max(...rows.map(row => sizes[row[col]]?.width || 0)));
	const rects = {};
	let y = 0;
	for (const row of rows)
	{
		let x = 0;
		for (const [col, id] of row.entries())
		{
			if (id)
			{
				const { width, height } = sizes[id];
				rects[id] =
				{
					x: x + (columnWidths[col] - width) / 2,
					y,
					width,
					height
				};
			}
			x += columnWidths[col] + (narrow ? 52 : 86);
		}
		y += Math.max(...row.map(id => sizes[id]?.height || 0)) + (narrow ? 52 : 126);
	}
	// A moved card can keep its offset as long as the new diagram sizes
	// leave enough room. Let the card follow the pointer during the drag.
	for (const [id, offset] of Object.entries(offsets))
	{
		const rect = rects[id];
		const moved = { ...rect, x: rect.x + offset.x, y: rect.y + offset.y };
		if (id === draggedId || !Object.keys(rects).some(other => other !== id && other !== draggedId && cardsOverlap(moved, rects[other])))
			rects[id] = moved;
	}
	return rects;
}

function center(rect)
{
	return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

// Clip a ray from the card centre to its border so links remain attached
// for any node size or drag position.
function port(rect, toward)
{
	const mid = center(rect);
	const dx = toward.x - mid.x;
	const dy = toward.y - mid.y;
	const fraction = 0.5 / Math.max(Math.abs(dx) / rect.width, Math.abs(dy) / rect.height, 0.001);
	return { x: mid.x + dx * fraction, y: mid.y + dy * fraction };
}

function crossesBox(a, b, rect)
{
	let enter = 0;
	let leave = 1;
	for (const [key, size] of [['x', 'width'], ['y', 'height']])
	{
		const delta = b[key] - a[key];
		const low = rect[key];
		const high = low + rect[size];
		if (delta === 0)
		{
			if (a[key] <= low || a[key] >= high) return false;
			continue;
		}
		const first = (low - a[key]) / delta;
		const last = (high - a[key]) / delta;
		enter = Math.max(enter, Math.min(first, last));
		leave = Math.min(leave, Math.max(first, last));
		if (enter >= leave) return false;
	}
	return true;
}

function roundedPath(points)
{
	let d = 'M ' + points[0].x + ' ' + points[0].y;
	for (let i = 1; i < points.length - 1; i++)
	{
		const corner = points[i];
		const towards = point =>
		{
			const dx = point.x - corner.x;
			const dy = point.y - corner.y;
			const t = Math.min(0.35, 10 / (Math.hypot(dx, dy) || 1));
			return (corner.x + t * dx) + ' ' + (corner.y + t * dy);
		};
		d += ' L ' + towards(points[i - 1]) + ' Q ' + corner.x + ' ' + corner.y + ' ' + towards(points[i + 1]);
	}
	return d + ' L ' + points.at(-1).x + ' ' + points.at(-1).y;
}

// Links may bend around cards but never use another component as a junction.
// Build the visible corner-to-corner segments once for the entire overview.
export function routeAtlasLinks(rects, links)
{
	const boxes = Object.entries(rects);
	const points = [];
	const centres = new Map();
	for (const [id, rect] of boxes)
	{
		centres.set(id, points.length);
		points.push({ ...center(rect), owner: id });
		const left = rect.x - LINK_CLEARANCE;
		const right = rect.x + rect.width + LINK_CLEARANCE;
		for (const x of [left, right])
			for (const y of [
			   rect.y - LINK_CLEARANCE,
			   rect.y + rect.height + LINK_CLEARANCE
			]) points.push({
			   x,
			   y
			});
	}
	const neighbours = points.map(() => []);
	for (let i = 0; i < points.length; i++)
	{
		const a = points[i];
		for (let j = 0; j < i; j++)
		{
			const b = points[j];
			if (boxes.some(([
			   id,
			   rect
			]) => id !== a.owner && id !== b.owner && crossesBox(a, b, rect))) continue;
			const length = Math.hypot(a.x - b.x, a.y - b.y);
			neighbours[i].push([j, length]);
			neighbours[j].push([i, length]);
		}
	}
	return links.map(([from, to, label, reason]) =>
	{
		const start = centres.get(from);
		const end = centres.get(to);
		const distance = new Map([[start, 0]]);
		const pending = new Set([start]);
		const previous = new Map();
		while (pending.size)
		{
			let here;
			for (const index of pending)
				if (here === undefined || distance.get(index) < distance.get(here)) here = index;
			if (here === end) break;
			pending.delete(here);
			for (const [next, length] of neighbours[here])
			{
				if (points[next].owner && next !== end) continue;
				const cost = distance.get(here) + length + 8;
				if (cost >= (distance.get(next) ?? Infinity)) continue;
				distance.set(next, cost);
				previous.set(next, here);
				pending.add(next);
			}
		}
		const path = [points[end]];
		for (let via = previous.get(end); via !== undefined && via !== start; via = previous.get(via)) path.unshift(points[via]);
		path.unshift(points[start]);
		const first = port(rects[from], path[1]);
		const last = port(rects[to], path.at(-2));
		path[0] = first;
		path[path.length - 1] = last;
		return { from, to, label, reason, d: roundedPath(path) };
	});
}
