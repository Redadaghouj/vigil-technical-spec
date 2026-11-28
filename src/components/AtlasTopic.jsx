import { useState } from 'react';
import { SECTION_LINKS } from '../data/architectureLinks';
import { CONNECTIONS, TOPICS } from '../data/architectureTopics';
import { SYSTEM_ATLAS } from '../data/systemAtlas';
import { indexAtlas } from '../utils/systemAtlas';
import FlowDiagram from './FlowDiagram';
import SourceLinks from './SourceLinks';

const EVIDENCE = indexAtlas(SYSTEM_ATLAS);

function SpecLinks({ sectionId, onNavigate })
{
	const { groups, screens } = SECTION_LINKS.get(sectionId);
	if (!groups.length && !screens.length) return null;
	return (
		<details className="atlas-notes">
			<summary>Routes and screens</summary>
			<dl>{groups.map(group => <div key={group.label}>
				<dt>{group.label}</dt>
				<dd>{group.endpoints.map(endpoint => <button key={endpoint.id} type="button" onClick={() => onNavigate('endpoints', endpoint.id)}>
					{endpoint.method} {endpoint.route}
				</button>)}</dd>
			</div>)}
			{screens.length > 0 && <div>
				<dt>{sectionId === 'offline-navigation' ? 'Navigation fallback' : 'Screens using these routes, including shared dashboard controls'}</dt>
				<dd>{screens.map(screen => <button key={screen.id} type="button" onClick={() => onNavigate('pages', null, screen.id)}>{screen.name}</button>)}</dd>
			</div>}</dl>
		</details>
	);
}

export default function AtlasTopic({ section, onOpen, onNavigate })
{
	const [showEvidence, setShowEvidence] = useState(false);
	const [, ...evidenceIds] = TOPICS[section.id];
	const links = CONNECTIONS.filter(([
	   a,
	   b
	]) => a === section.id || b === section.id);
	return (
		<div className="atlas-topic">
			<p className="atlas-topic-summary">{section.summary}</p>
			<FlowDiagram source={section.diagram} title={section.title} compact embedded />
			<details className="atlas-notes">
				<summary>Linked components · {links.length}</summary>
				<dl>{links.map(([a, b, label, reason]) =>
				{
					const other = a === section.id ? b : a;
					return <div key={other}>
						<dt><button type="button" onClick={() => onOpen(other)}>{TOPICS[other][0]} ↗</button> · {label}</dt>
						<dd>{reason}</dd>
					</div>;
				})}</dl>
			</details>
			<details className="atlas-notes" onToggle={event => setShowEvidence(event.currentTarget.open)}>
				<summary>Implementation notes and source evidence</summary>
				{showEvidence && <dl>
					{section.items.map(item => <div key={item.title}><dt>{item.title}{item.status && <small> · {item.status}</small>}</dt><dd>{item.text}</dd></div>)}
					{evidenceIds.map(id =>
					{
						const node = EVIDENCE.get(id);
						return <div key={id}><dt>{node.title}</dt><dd>{node.description}<SourceLinks source={node.source} /></dd></div>;
					})}
				</dl>}
			</details>
			<SpecLinks sectionId={section.id} onNavigate={onNavigate} />
		</div>
	);
}
