import { Blocks, Mountain, Route, Waves, ClipboardCheck, ShieldCheck, BadgeCheck, Leaf, Wrench, TrainFrontTunnel, ChartNoAxesCombined, Users, Network, HardHat, Globe, Bridge, Anchor, TrainFront, Zap, Droplets, Building2, Landmark, ArrowRightLeft, Compass, Award } from 'lucide-react';

const icons = {
  concrete: Blocks, 'earthwork-foundations': Mountain, roads: Route,
  'rivers-disaster-prevention': Waves, 'construction-management': ClipboardCheck,
  'safety-laws': ShieldCheck, 'quality-management': BadgeCheck,
  'environment-decarbonization': Leaf, 'maintenance-asset-management': Wrench,
  tunnels: TrainFrontTunnel, 'economic-management': ChartNoAxesCombined,
  'human-resource-management': Users, 'information-management': Network,
  'safety-management-cem': HardHat, 'social-environment-management': Globe,
  'bridges-steel': Bridge, 'ports-coasts': Anchor, railways: TrainFront, 'dams-power': Zap,
  'water-sewerage': Droplets, 'urban-regional-planning': Building2,
  'municipal-civil-engineers': Landmark, 'owner-side-career': ArrowRightLeft, 'consultant-engineers': Compass, 'pe-pay-raise': Award,
};
export default function TopicIcon({ slug, className = 'mb-4' }: { slug: string; className?: string }) {
  const Icon = icons[slug as keyof typeof icons] ?? Blocks;
  return <Icon size={28} aria-hidden="true" className={`${className} text-(--accent)`.trim()} />;
}
