import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCHITECTURE_SECTIONS, ENDPOINTS, PAGES } from '../src/data/index.js';
import { SYSTEM_ATLAS } from '../src/data/systemAtlas.js';
import { cameraFor, cardsOverlap, layoutAtlas, routeAtlasLinks } from '../src/utils/atlasLayout.js';
import { indexAtlas } from '../src/utils/systemAtlas.js';
import { CONNECTIONS, OVERVIEW_CONNECTIONS, TOPICS } from '../src/data/architectureTopics.js';
import { ITEM_TOPICS, SECTION_LINKS } from '../src/data/architectureLinks.js';

test('every architecture topic has a diagram, an atlas destination and distinct named connections', () =>
{
	assert.deepEqual(new Set(Object.keys(TOPICS)), new Set(ARCHITECTURE_SECTIONS.map(section => section.id)));
	const atlas = indexAtlas(SYSTEM_ATLAS);
	const pairs = new Set();
	for (const [id, [, ...evidenceIds]] of Object.entries(TOPICS))
	{
		assert.ok(evidenceIds.length && evidenceIds.every(atlasId => atlas.has(atlasId)), id);
		assert.ok(CONNECTIONS.some(([a, b]) => a === id || b === id), id);
	}
	for (const [a, b, label, reason] of CONNECTIONS)
	{
		assert.ok(TOPICS[a] && TOPICS[b] && a !== b);
		assert.ok(label && reason);
		const key = [a, b].sort().join('/');
		assert.ok(!pairs.has(key), key);
		pairs.add(key);
	}
});

test('source contracts, shared screens and reverse links describe exactly the same membership', () =>
{
	const catalog = [...ENDPOINTS, ...PAGES];
	for (const [topic, { groups, screens }] of SECTION_LINKS)
	{
		assert.ok(groups.every(group => group.endpoints.length));
		const linked = new Set([...groups.flatMap(group => group.endpoints), ...screens]);
		for (const item of catalog)
			assert.equal(ITEM_TOPICS.get(item.id)?.includes(topic) ?? false, linked.has(item), topic + '/' + item.id);
	}
	for (const id of ['ep-llm-analyze', 'page-ai', 'page-status']) assert.equal(ITEM_TOPICS.has(id), false);
	assert.ok(ITEM_TOPICS.get('page-settings-account').includes('alert-connection'), 'shared dashboard socket');
	assert.ok(ITEM_TOPICS.get('ep-alerts-trigger-evaluation').includes('telemetry'));
	assert.ok(!ITEM_TOPICS.get('ep-alerts-list').includes('offline-navigation'));
	const storage = SECTION_LINKS.get('databases').groups;
	for (const endpoint of ENDPOINTS)
		assert.deepEqual(storage.filter(group => group.endpoints.includes(endpoint)).map(group => group.label).sort(), [...endpoint.tables].sort());
});

test('open diagrams reserve space and every documented edge stays attached to its cards', () =>
{
	const sizes = Object.fromEntries(Object.keys(TOPICS).map(id => [id, { width: 196, height: 70 }]));
	sizes.telemetry = { width: 880, height: 950 };
	sizes.delivery = { width: 880, height: 1500 };
	for (const narrow of [false, true])
	{
		const rects = layoutAtlas(sizes, { telemetry: { x: 0, y: 180 }, deployment: { x: 300, y: 0 } }, narrow);
		const boxes = Object.values(rects);
		assert.deepEqual(new Set(Object.keys(rects)), new Set(Object.keys(TOPICS)));
		assert.ok(boxes.every((box, i) => boxes.slice(i + 1).every(other => !cardsOverlap(box, other))));
		const edges = routeAtlasLinks(rects, CONNECTIONS);
		assert.equal(edges.length, CONNECTIONS.length);
		function onBorder(x, y, { x: left, y: top, width, height })
		{
			const right = left + width;
			const bottom = top + height;
			const epsilon = 0.001;
			return x >= left - epsilon && x <= right + epsilon && y >= top - epsilon && y <= bottom + epsilon
				&& [x - left, x - right, y - top, y - bottom].some(delta => Math.abs(delta) < epsilon);
		}
		for (const { from, to, d } of edges)
		{
			const [, startX, startY] = d.split(' ');
			const [endX, endY] = d.split(' ').slice(-2);
			assert.ok(onBorder(Number(startX), Number(startY), rects[from]), from + '/' + to);
			assert.ok(onBorder(Number(endX), Number(endY), rects[to]), from + '/' + to);
		}
	}
});

test('the atlas camera fits cards to the limiting axis and includes the full map after zooming out', () =>
{
	const rects =
	{
		wide: { x: -400, y: 30, width: 1000, height: 160 },
		tall: { x: 670, y: 300, width: 320, height: 1000 },
	};
	const viewport = { width: 800, height: 500 };
	for (const [id, scale] of [['wide', 776 / 1000], ['tall', 476 / 1000]])
	{
		const camera = cameraFor({ mode: 'focus', id }, rects, viewport);
		const card = rects[id];
		assert.equal(camera.scale, scale);
		assert.ok(Math.abs(camera.x + (card.x + card.width / 2) * scale - viewport.width / 2) < 0.001);
		assert.ok(Math.abs(camera.y + (card.y + card.height / 2) * scale - viewport.height / 2) < 0.001);
	}
	const camera = cameraFor({ mode: 'fit' }, rects, viewport);
	for (const card of Object.values(rects))
	{
		assert.ok(camera.x + card.x * camera.scale >= 12);
		assert.ok(camera.y + card.y * camera.scale >= 12);
		assert.ok(camera.x + (card.x + card.width) * camera.scale <= viewport.width - 12);
		assert.ok(camera.y + (card.y + card.height) * camera.scale <= viewport.height - 12);
	}
});

test('overview links connect every topic using documented relationships', () =>
{
	const overview = CONNECTIONS.filter(([from, to]) => OVERVIEW_CONNECTIONS.has(from + '/' + to));
	assert.equal(overview.length, OVERVIEW_CONNECTIONS.size);
	const pending = ['overview'];
	const visited = new Set(pending);
	for (const id of pending)
	{
		for (const [from, to] of overview)
		{
			const other = from === id ? to : to === id ? from : null;
			if (!other || visited.has(other)) continue;
			visited.add(other);
			pending.push(other);
		}
	}
	assert.deepEqual(visited, new Set(Object.keys(TOPICS)));
	assert.equal(overview.length, visited.size - 1);
});
