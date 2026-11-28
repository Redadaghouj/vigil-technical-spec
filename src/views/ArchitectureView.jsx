import SystemAtlas from '../components/SystemAtlas';

export default function ArchitectureView({
	target,
	onNavigate,
	onExitFullscreen
})
{
	return <section className="spec-architecture" aria-labelledby="atlas-title">
		<h1 id="atlas-title">Vigil system atlas</h1>
		<p className="atlas-intro">Follow telemetry from HTTPS ingress to storage, then see how a triggered alert reaches the dashboard and the local model.</p>
		<SystemAtlas target={target} onNavigate={onNavigate} onExitFullscreen={onExitFullscreen} />
	</section>;
}
