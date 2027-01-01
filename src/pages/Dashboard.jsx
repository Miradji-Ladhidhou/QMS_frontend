import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Filter,
  MessageSquareWarning,
  RefreshCw,
  ShieldAlert,
  Siren,
  Thermometer,
  TrendingDown,
  Truck,
  Users2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api.js';
import { useCurrentUser } from '../lib/useCurrentUser.js';
import { useMenuVisibility } from '../lib/useMenuVisibility.js';
import { useTenant } from '../lib/useTenant.js';
import { useUsers } from '../lib/useUsers.js';

// Se met à jour toutes les 30s plutôt qu'à chaque seconde : l'heure affichée n'a besoin
// d'être qu'approximativement fraîche ici, pas d'un vrai chronomètre — inutile de re-render
// toute la page au rythme d'une horloge.
function useLiveClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(interval);
  }, []);
  return now;
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function StatCard({ icon: Icon, label, value, accent }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${accent}`}>
        <Icon size={22} />
      </div>
      <div>
        <p className="text-2xl font-semibold text-slate-900">{value}</p>
        <p className="text-sm text-slate-500">{label}</p>
      </div>
    </div>
  );
}

function StatSkeleton() {
  return (
    <div className="flex animate-pulse items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="h-11 w-11 shrink-0 rounded-lg bg-slate-200" />
      <div className="flex-1 space-y-2">
        <div className="h-6 w-12 rounded bg-slate-200" />
        <div className="h-3 w-20 rounded bg-slate-200" />
      </div>
    </div>
  );
}

// `to` optionnel : rend la carte cliquable vers l'outil concerné (comme le bandeau "en
// retard" plus haut), sans rien changer pour les 3 widgets existants qui ne l'utilisaient pas.
function WidgetCard({ title, to, children, value, showZeroMetrics }) {
  if (value === 0 && !showZeroMetrics) return null;
  const Wrapper = to ? Link : 'div';
  const wrapperProps = to ? { to } : {};
  return (
    <Wrapper
      {...wrapperProps}
      className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${
        to ? 'block transition-colors hover:border-primary/40 hover:shadow-md' : ''
      }`}
    >
      <h2 className="mb-3 text-sm font-semibold text-slate-900 sm:text-base">{title}</h2>
      {children}
    </Wrapper>
  );
}

function OverdueNote({ count }) {
  if (!count) return null;
  return <p className="mt-1 text-xs font-medium text-red-600">{count} en retard</p>;
}

const ACTIVITY_MODULE_LABELS = {
  capas: 'CAPA',
  audits: 'Audit',
  complaints: 'Réclamation',
  risks: 'Risque',
  documents: 'Document',
  haccp: 'HACCP',
};

const DUE_MODULE_LABELS = {
  capa: 'CAPA',
  document: 'Document',
  training: 'Formation',
  task: 'Tâche',
  audit: 'Audit',
  complaint: 'Réclamation',
  risk: 'Risque',
  supplier: 'Fournisseur',
  pdca: 'PDCA',
  review_action: 'Action de revue',
  management_review: 'Revue de direction',
  register: 'Registre',
};

function formatRelativeTime(dateStr) {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `il y a ${days}j`;
  return new Date(dateStr).toLocaleDateString('fr-FR');
}

function RecentActivityPanel({ items }) {
  const [expanded, setExpanded] = useState(false);
  if (items === null) {
    return (
      <div className="mt-6 animate-pulse rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4 h-4 w-40 rounded bg-slate-200" />
        <div className="space-y-2">
          {[0, 1, 2].map((key) => (
            <div key={key} className="h-5 rounded bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="mb-3 text-sm font-semibold text-slate-900 sm:text-base">Activité récente</h2>
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">Aucune activité récente.</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {(expanded ? items : items.slice(0, 3)).map((item) => (
              <li key={`${item.module}-${item.id}`}>
                <Link to={item.link} className="flex items-center justify-between gap-3 py-2 hover:text-primary">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                      {ACTIVITY_MODULE_LABELS[item.module] || item.module}
                    </span>
                    <span className="truncate text-sm text-slate-700">
                      {item.action === 'created' ? 'Créé' : 'Modifié'} — {item.label}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs text-slate-400">{formatRelativeTime(item.timestamp)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {items.length > 3 && (
            <button type="button" onClick={() => setExpanded((visible) => !visible)} aria-expanded={expanded} className="mt-2 text-xs font-medium text-primary hover:underline">
              {expanded ? 'Réduire' : `Voir les ${items.length - 3} autres activités`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function WidgetSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-4 h-4 w-40 rounded bg-slate-200" />
      <div className="h-8 w-24 rounded bg-slate-200" />
    </div>
  );
}

function BigNumber({ value, suffix }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-3xl font-semibold text-slate-900">{value}</span>
      <span className="text-sm text-slate-500">{suffix}</span>
    </div>
  );
}

// Juste le nom + un badge "Sous l'objectif" — délibérément sans valeur ni graphique : afficher
// une moyenne ou un pourcentage ici prêtait à confusion (le chiffre ne correspond à aucune
// valeur affichée ailleurs dans l'app d'un simple coup d'œil). Pour voir le détail d'un KPI
// précis (valeur, cible, historique), il faut ouvrir sa fiche — ce que fait déjà le clic sur
// la carte entière (voir WidgetCard to="/kpis" plus bas).
function KpiPreviewRow({ kpi }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <p className="min-w-0 truncate text-sm text-slate-700">{kpi.name}</p>
      <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
        Sous l'objectif
      </span>
    </div>
  );
}

function TrendBadge({ trend, negativeIsImprovement = false }) {
  if (trend === null || trend === undefined || trend === 0) return null;
  const improvement = negativeIsImprovement ? trend < 0 : trend > 0;
  return (
    <span className={`mt-2 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
      improvement ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
    }`}>
      {trend > 0 ? '+' : ''}{trend} sur 30 jours
    </span>
  );
}

function ExecutiveCard({ icon: Icon, label, value, detail, to, trend, negativeIsImprovement = false, tone = 'slate' }) {
  const toneClasses = {
    slate: 'bg-slate-100 text-slate-700',
    blue: 'bg-blue-50 text-blue-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
  };
  return (
    <Link to={to} className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-3xl font-bold tracking-tight text-slate-950">{value}</p>
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${toneClasses[tone]}`}>
          <Icon size={20} />
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">{detail}</p>
      <TrendBadge trend={trend} negativeIsImprovement={negativeIsImprovement} />
    </Link>
  );
}

function ActionCenter({ stats, overdueItems, users, loading }) {
  if (loading || !stats) {
    return (
      <section className="h-[230px] animate-pulse rounded-2xl border border-slate-200 bg-white p-5">
        <div className="h-5 w-40 rounded bg-slate-200" />
        <div className="mt-5 space-y-3">
          {[0, 1, 2].map((key) => <div key={key} className="h-10 rounded bg-slate-100" />)}
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">À traiter maintenant</p>
          <p className="mt-1 text-xs text-slate-500">Échéances dépassées et priorités immédiates</p>
        </div>
        <Link to="/planning?overdue=1" className="shrink-0 text-xs font-semibold text-primary hover:underline">
          Voir le planning
        </Link>
      </div>

      {stats.overdue.total === 0 ? (
        <div className="mt-5 flex min-h-36 items-center gap-4 rounded-xl border border-emerald-100 bg-emerald-50 px-5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 size={24} />
          </div>
          <div>
            <p className="font-semibold text-emerald-900">Aucune échéance en retard</p>
            <p className="mt-1 text-sm text-slate-600">Tous les outils sont à jour selon le périmètre affiché.</p>
          </div>
        </div>
      ) : overdueItems?.length ? (
        <ul className="mt-3 divide-y divide-slate-100">
          {overdueItems.slice(0, 4).map((item) => {
            const assignee = users.find((user) => user.id === (item.assignee_id || item.assigned_to));
            return (
              <li key={`${item.type}-${item.id}`}>
                <Link to={item.link} className="grid grid-cols-[92px_minmax(0,1fr)_76px] items-center gap-3 py-3 text-sm hover:text-primary">
                  <span className="text-xs font-semibold text-slate-500">{DUE_MODULE_LABELS[item.type] || item.type}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-800">{item.title}</span>
                    {assignee && <span className="block truncate text-xs text-slate-500">{assignee.full_name}</span>}
                  </span>
                  <time dateTime={item.date} className="text-right text-xs font-semibold text-red-700">
                    {item.date?.slice(0, 10).split('-').reverse().join('/')}
                  </time>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          Chargement du détail des échéances…
        </p>
      )}
    </section>
  );
}

function QualityHealthPanel({ stats, overdueItems, visibleMenuKeys, isMember }) {
  const moduleVisible = (key) => !visibleMenuKeys || visibleMenuKeys.includes(key);
  const critical =
    (stats.overdue.total > 0 ? 1 : 0) +
    (!isMember && moduleVisible('kpis') && stats.kpis.off_target > 0 ? 1 : 0) +
    (moduleVisible('audits') && stats.audits.overdue > 0 ? 1 : 0) +
    (moduleVisible('complaints') && stats.complaints.overdue > 0 ? 1 : 0) +
    (moduleVisible('risks') && stats.risks.overdue > 0 ? 1 : 0) +
    (!isMember && moduleVisible('haccp') && (stats.haccp.overdue_ccps > 0 || stats.haccp.deviating_ccps > 0) ? 1 : 0);

  const overdueLinks = (overdueItems || []).slice(0, 4).map((item) => ({
    id: `${item.type}-${item.id}`,
    label: item.title,
    detail: DUE_MODULE_LABELS[item.type] || item.type,
    to: item.link,
  }));
  const kpiLinks = !isMember && moduleVisible('kpis')
    ? (stats.kpis.preview || []).map((kpi) => ({
        id: `kpi-${kpi.id}`,
        label: kpi.name,
        detail: 'KPI hors cible',
        to: `/kpis/${kpi.id}`,
      }))
    : [];
  const haccpLinks = !isMember && moduleVisible('haccp')
    ? [
        ...(stats.haccp.overdue_ccps > 0 ? [{
          id: 'haccp-overdue',
          label: `${stats.haccp.overdue_ccps} relevé${stats.haccp.overdue_ccps > 1 ? 's' : ''} HACCP en retard`,
          detail: 'Surveillance HACCP',
          to: '/haccp',
        }] : []),
        ...(stats.haccp.deviating_ccps > 0 ? [{
          id: 'haccp-deviation',
          label: `${stats.haccp.deviating_ccps} CCP en dérive`,
          detail: 'Surveillance HACCP',
          to: '/haccp',
        }] : []),
      ]
    : [];
  const attentionLinks = [...overdueLinks, ...kpiLinks, ...haccpLinks].slice(0, 5);
  const status = critical > 0
    ? {
        label: 'Action requise',
        detail: attentionLinks.length > 0
          ? `${attentionLinks.length} élément${attentionLinks.length > 1 ? 's' : ''} à traiter`
          : `${critical} point${critical > 1 ? 's' : ''} nécessitant une attention`,
        tone: 'text-red-700',
        bg: 'bg-red-50',
        dot: 'bg-red-500',
      }
    : { label: 'Sous contrôle', detail: 'Aucun signal critique détecté', tone: 'text-emerald-700', bg: 'bg-emerald-50', dot: 'bg-emerald-500' };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-semibold text-slate-900">État du SMQ</p>
      <div className={`mt-4 flex items-center gap-3 rounded-xl px-4 py-4 ${status.bg}`}>
        <span className={`h-3 w-3 shrink-0 rounded-full ${status.dot}`} />
        <div>
          <p className={`font-semibold ${status.tone}`}>{status.label}</p>
          <p className="mt-0.5 text-xs text-slate-600">{status.detail}</p>
        </div>
      </div>
      {attentionLinks.length > 0 ? (
        <div className="mt-3 divide-y divide-slate-100">
          {attentionLinks.map((item) => (
            <Link key={item.id} to={item.to} className="flex items-center gap-3 py-3 hover:text-primary">
              <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-800">{item.label}</span>
                <span className="block text-xs text-slate-500">{item.detail}</span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-slate-400">Ouvrir</span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500">Aucun élément précis à traiter.</p>
      )}
    </section>
  );
}

function CapaStatusChart({ stats }) {
  const data = [
    { name: 'Ouvertes', value: stats.capas.open, color: '#2563eb' },
    { name: 'En cours', value: stats.capas.in_progress, color: '#f59e0b' },
    { name: 'En retard', value: stats.capas.overdue, color: '#ef4444' },
    { name: 'Clôturées', value: stats.capas.closed, color: '#10b981' },
  ].filter((item) => item.value > 0);
  const total = data.reduce((sum, item) => sum + item.value, 0);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-900">Répartition des CAPA</p>
          <p className="mt-1 text-xs text-slate-500">Statut des actions correctives</p>
        </div>
        <Link to="/capas" className="text-xs font-semibold text-primary hover:underline">Voir tout</Link>
      </div>
      {total === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-slate-500">Aucune CAPA à afficher</div>
      ) : (
        <div className="mt-2 grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_180px]">
          <div className="relative h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={58} outerRadius={88} paddingAngle={3} stroke="none">
                  {data.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(value, name) => [`${value} CAPA`, name]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-bold text-slate-950">{total}</span>
              <span className="text-xs text-slate-500">CAPA au total</span>
            </div>
          </div>
          <div className="space-y-2">
            {data.map((item) => (
              <Link key={item.name} to="/capas" className="flex items-center justify-between gap-3 text-sm hover:text-primary">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.name}
                </span>
                <span className="font-semibold text-slate-900">{item.value}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function ModuleLoadChart({ stats, visibleMenuKeys, isMember }) {
  const moduleVisible = (key) => !visibleMenuKeys || visibleMenuKeys.includes(key);
  const data = [
    { name: 'Audits', value: stats.audits.active, color: '#2563eb', visible: moduleVisible('audits') },
    { name: 'Risques', value: stats.risks.active, color: '#7c3aed', visible: moduleVisible('risks') },
    { name: 'Réclamations', value: stats.complaints.active, color: '#e11d48', visible: moduleVisible('complaints') },
    { name: 'Retards', value: stats.overdue.total, color: '#ef4444', visible: true },
    { name: 'KPI hors cible', value: stats.kpis.off_target, color: '#f59e0b', visible: !isMember && moduleVisible('kpis') },
  ].filter((item) => item.visible && item.value > 0);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <p className="text-sm font-semibold text-slate-900">Charge qualité actuelle</p>
        <p className="mt-1 text-xs text-slate-500">Volumes actifs sur les principaux axes</p>
      </div>
      {data.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-slate-500">Aucune donnée active</div>
      ) : (
        <div className="mt-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }}>
              <CartesianGrid stroke="#e2e8f0" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" width={96} tick={{ fill: '#475569', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(value) => [`${value}`, 'Volume']} />
              <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={18}>
                {data.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

export default function Dashboard() {
  const currentUser = useCurrentUser();
  const tenant = useTenant();
  const users = useUsers();
  const role = currentUser?.role;
  const isMember = role === 'member';
  // null tant que non chargé => tout afficher, comme Layout.jsx (évite un flash "carte visible
  // puis disparaît" pendant le court instant avant que /tenant/menu ait répondu).
  const visibleMenuKeys = useMenuVisibility();
  const isModuleVisible = (key) => !visibleMenuKeys || visibleMenuKeys.includes(key);
  const canFilterByService = role === 'admin' || role === 'manager';
  const now = useLiveClock();
  const timeZone = tenant?.timezone || 'UTC';

  const [stats, setStats] = useState(null);
  const [allServices, setAllServices] = useState([]);
  const [selectedServiceIds, setSelectedServiceIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [recentActivity, setRecentActivity] = useState(null);
  const [overdueItems, setOverdueItems] = useState(null);
  const [showZeroMetrics, setShowZeroMetrics] = useState(false);
  const statsRequestRef = useRef(0);

  async function loadStats(serviceIds) {
    const requestId = ++statsRequestRef.current;
    setError('');
    setOverdueItems(null);
    const params = serviceIds.length > 0 ? { service_id: serviceIds } : {};
    const [statsResult, planningResult] = await Promise.allSettled([
      api.get('/dashboard/stats', { params }),
      api.get('/planning', { params }),
    ]);
    if (requestId !== statsRequestRef.current) return;
    if (statsResult.status === 'fulfilled') setStats(statsResult.value.data);
    else setError('Impossible de charger le tableau de bord.');
    setOverdueItems(planningResult.status === 'fulfilled' && statsResult.status === 'fulfilled'
      ? planningResult.value.data.items.filter((item) => item.is_overdue).slice(0, 5)
      : []);
  }

  async function loadRecentActivity() {
    try {
      const { data } = await api.get('/dashboard/recent-activity');
      setRecentActivity(data);
    } catch {
      setRecentActivity([]);
    }
  }

  useEffect(() => {
    if (!role) return;

    let cancelled = false;

    async function init() {
      setLoading(true);

      if (role !== 'member') {
        try {
          const { data } = await api.get('/services');
          if (!cancelled) setAllServices(data.filter((service) => service.is_active));
        } catch {
          // Liste vide si indisponible : le sélecteur reste vide, non bloquant pour le reste.
        }
      }

      // Le montage n'envoie jamais service_id : le backend gère lui-même le filtrage par
      // défaut selon le rôle (manager -> ses services, admin -> tout le tenant). Les cases
      // cochées ci-dessous ne font que représenter visuellement ce périmètre par défaut.
      let initialSelected = [];
      if (role === 'manager') {
        try {
          const { data } = await api.get('/services/my-services');
          if (!cancelled) initialSelected = data.map((service) => service.id);
        } catch {
          // Pas de présélection si l'appel échoue — dégrade sans bloquer le dashboard.
        }
      }

      if (cancelled) return;
      setSelectedServiceIds(initialSelected);
      await loadStats([]);
      if (canFilterByService) loadRecentActivity();
      if (!cancelled) setLoading(false);
    }

    init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  function handleToggleService(serviceId) {
    setSelectedServiceIds((prev) => {
      const next = prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId];
      loadStats(next);
      return next;
    });
  }

  const capaTitle = isMember ? 'Mes CAPA' : 'CAPA de l’entreprise';
  const trainingsTitle = isMember ? 'Mes formations à renouveler' : 'Formations à renouveler';
  // Audits/réclamations/risques : un member peut être personnellement auditeur/assigné/
  // responsable (voir dashboard.js), ce widget a donc un sens pour tous les rôles — seul le
  // titre change pour refléter le scope (personnel vs entreprise), comme CAPA/formations.
  const auditsTitle = isMember ? 'Mes audits en cours' : 'Audits en cours';
  const complaintsTitle = isMember ? 'Mes réclamations ouvertes' : 'Réclamations ouvertes';
  const risksTitle = isMember ? 'Mes risques actifs' : 'Risques actifs';
  // PDCA a un porteur individuel (owner, voir dashboard.js) comme les risques ci-dessus — même
  // titre personnalisé. Accidents n'en a pas (injured_user_id désigne la personne blessée, pas
  // un porteur de suivi) : reste sur un titre fixe, comme fournisseurs/revues de direction.
  const pdcaTitle = isMember ? 'Mes projets PDCA actifs' : 'Projets PDCA actifs';

  const capaCards = [
    { id: 'open', label: 'Ouvertes', icon: ClipboardList, accent: 'bg-blue-100 text-blue-700' },
    { id: 'in_progress', label: 'En cours', icon: ClipboardList, accent: 'bg-amber-100 text-amber-700' },
    { id: 'overdue', label: 'En retard', icon: AlertTriangle, accent: 'bg-red-100 text-red-700' },
    { id: 'closed', label: 'Clôturées', icon: ClipboardList, accent: 'bg-emerald-100 text-emerald-700' },
  ];
  const zeroWidgetCount = stats ? [
    !isMember && isModuleVisible('documents') && stats.documents.to_review,
    isModuleVisible('trainings') && stats.trainings.to_renew,
    !isMember && isModuleVisible('kpis') && stats.kpis.off_target,
    !isMember && isModuleVisible('haccp') && stats.haccp.active_plans,
    isModuleVisible('audits') && stats.audits.active,
    isModuleVisible('complaints') && stats.complaints.active,
    isModuleVisible('risks') && stats.risks.active,
    !isMember && isModuleVisible('suppliers') && stats.suppliers.active,
    !isMember && isModuleVisible('management-reviews') && stats.management_reviews.draft,
    !isMember && isModuleVisible('accidents') && stats.accidents.open,
    isModuleVisible('pdca') && stats.pdca.active,
  ].filter((value) => value === 0).length + (isModuleVisible('capas') ? capaCards.filter((card) => stats.capas[card.id] === 0).length : 0) : 0;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Pilotage qualité</p>
          <h1 className="mt-1 text-xl font-semibold text-slate-950 sm:text-2xl">Tableau de bord</h1>
          <p className="mt-1 text-sm text-slate-500">
            {currentUser?.full_name ? `Bonjour, ${currentUser.full_name.split(' ')[0]} · ` : ''}
            {capitalize(new Intl.DateTimeFormat('fr-FR', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now))}
            {' · '}
            {new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit' }).format(now)}
          </p>
        </div>
        {stats && (
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm">
            Données consolidées
          </span>
        )}
      </div>

      {error && (
        <p className="mt-3 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          <AlertTriangle size={16} />
          {error}
        </p>
      )}

      {canFilterByService && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <div className="flex items-center gap-2 font-semibold text-slate-700">
            <Filter size={16} />
            <span>Services</span>
          </div>
          {allServices.length === 0 ? (
            <p className="text-slate-500">Aucun service configuré</p>
          ) : (
            <details className="group relative">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <span>
                  {selectedServiceIds.length === 0
                    ? role === 'manager'
                      ? 'Mes services par défaut'
                      : 'Vue globale'
                    : selectedServiceIds.length === 1
                      ? allServices.find((service) => service.id === selectedServiceIds[0])?.name || '1 service'
                      : `${selectedServiceIds.length} services sélectionnés`}
                </span>
                <ChevronDown size={16} className="text-slate-500 transition-transform group-open:rotate-180" />
              </summary>
              <div className="absolute left-0 z-20 mt-2 max-h-72 w-72 max-w-[calc(100vw-3rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                <div className="border-b border-slate-100 px-3 pb-2 pt-1">
                  <h2 className="text-sm font-semibold text-slate-800">Filtrer par service</h2>
                  <p className="mt-0.5 text-xs text-slate-500">Sélectionnez un ou plusieurs services.</p>
                </div>
                {selectedServiceIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedServiceIds([]);
                      loadStats([]);
                    }}
                    className="mb-1 w-full rounded-md px-3 py-2 text-left text-sm font-medium text-primary hover:bg-slate-50"
                  >
                    {role === 'manager' ? 'Mes services par défaut' : 'Vue globale'}
                  </button>
                )}
                <div className="space-y-1">
                  {allServices.map((service) => (
                    <label
                      key={service.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={selectedServiceIds.includes(service.id)}
                        onChange={() => handleToggleService(service.id)}
                        className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                      />
                      <span className="min-w-0 truncate">{service.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </details>
          )}
        </div>
      )}

      <section className="mt-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ExecutiveCard
            icon={AlertTriangle}
            label="Échéances en retard"
            value={stats?.overdue.total ?? '—'}
            detail="À traiter dans le planning"
            to="/planning?overdue=1"
            tone={stats?.overdue.total > 0 ? 'red' : 'slate'}
          />
          {isModuleVisible('capas') && (
            <ExecutiveCard
              icon={ClipboardList}
              label="Actions actives"
              value={stats ? stats.capas.open + stats.capas.in_progress : '—'}
              detail={stats ? `${stats.capas.overdue} en retard · ${stats.capas.closed} clôturée(s)` : 'Chargement'}
              to="/capas"
              trend={stats?.trends?.['capas.open']}
              negativeIsImprovement
              tone="blue"
            />
          )}
          {isModuleVisible('audits') && (
            <ExecutiveCard
              icon={ClipboardCheck}
              label="Audits en cours"
              value={stats?.audits.active ?? '—'}
              detail={stats ? `${stats.audits.overdue} en retard` : 'Chargement'}
              to="/audits"
              trend={stats?.trends?.['audits.active']}
              negativeIsImprovement
              tone="amber"
            />
          )}
          {isModuleVisible('risks') && (
            <ExecutiveCard
              icon={ShieldAlert}
              label="Risques suivis"
              value={stats?.risks.active ?? '—'}
              detail={stats ? `${stats.risks.overdue} en retard` : 'Chargement'}
              to="/risks"
              trend={stats?.trends?.['risks.active']}
              negativeIsImprovement
              tone="red"
            />
          )}
        </div>

        {stats && (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(260px,.45fr)]">
            <ActionCenter stats={stats} overdueItems={overdueItems} users={users} loading={loading} />
            <QualityHealthPanel stats={stats} overdueItems={overdueItems} visibleMenuKeys={visibleMenuKeys} isMember={isMember} />
          </div>
        )}

        {stats && (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {isModuleVisible('capas') && <CapaStatusChart stats={stats} />}
            <ModuleLoadChart stats={stats} visibleMenuKeys={visibleMenuKeys} isMember={isMember} />
          </div>
        )}
      </section>

      {canFilterByService && <RecentActivityPanel items={recentActivity} />}


    </div>
  );
}
