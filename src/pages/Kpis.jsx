import { useEffect, useMemo, useRef, useState } from 'react';
import { generateAi, useSavedAiResult } from '../lib/aiGenerations.js';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  ClipboardCheck,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FileType,
  Folder,
  FolderCog,
  FolderInput,
  FolderPlus,
  History,
  LineChart as LineChartIcon,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api.js';
import { AiModuleGate, useAiModule } from '../lib/aiModules.jsx';
import { useUsers } from '../lib/useUsers.js';
import {
  EMPTY_SERIES_SETTINGS_FORM,
  formatTarget,
  resolveSeriesSettings,
  seriesSettingsPayload,
  seriesSettingsToForm,
  validateSeriesSettingsForm,
} from '../lib/kpiSeriesSettings.js';
import { getKpiStatus, KPI_STATUS_BADGE_STYLES, KPI_STATUS_LABELS, KPI_STATUS_STYLES } from '../lib/kpiStatus.js';
import { exportToCsv } from '../lib/csvExport.js';
import { exportTableCsv, exportToWord, getXlsxDownload } from '../lib/pdfExport.js';
import ExportMenu from '../components/ExportMenu.jsx';
import { isManagerRole } from '../lib/roles.js';
import { useCurrentUser } from '../lib/useCurrentUser.js';
import { useSort } from '../lib/useSort.js';
import SortSelect from '../components/SortSelect.jsx';
import { openBlankTab } from '../lib/openInNewTab.js';
import { resolvePersonalCategoryId } from '../lib/personalCategory.js';
import FolderBreadcrumb from '../components/FolderBreadcrumb.jsx';
import AutoTextarea from '../components/AutoTextarea.jsx';
import CategoryVisibilityField from '../components/CategoryVisibilityField.jsx';
import BulkSelectionBar from '../components/BulkSelectionBar.jsx';
import SelectAllToggle from '../components/SelectAllToggle.jsx';
import BulkMoveCategoryModal from '../components/BulkMoveCategoryModal.jsx';
import ManageCategoriesModal from '../components/ManageCategoriesModal.jsx';
import SortableTh from '../components/SortableTh.jsx';
import PageGuide from '../components/PageGuide.jsx';
import ShareRecordPanel from '../components/ShareRecordPanel.jsx';
import Pagination from '../components/Pagination.jsx';
import { evidenceColumnLabel, evidenceValueLabel } from '../lib/moduleKpiEvidence.js';
import AuditReading from '../components/moduleKpis/AuditReading.jsx';
import Sparkline from '../components/moduleKpis/Sparkline.jsx';

const LINE_COLOR = '#1F3864';
const GRID_COLOR = '#e2e8f0';
const MUTED_COLOR = '#94a3b8';
// Trait plein violet pour la ligne d'objectif : distinct des couleurs de statut et des séries.
const TARGET_COLOR = '#7C3AED';
// Ordre catégoriel fixe (jamais recyclé par index) pour distinguer plusieurs séries sur un
// même graphique — la 1ère couleur reste LINE_COLOR pour ne rien changer au cas mono-série.
const SERIES_COLORS = ['#1F3864', '#E69F00', '#009E73', '#CC79A7', '#0072B2', '#D55E00'];

// Même fenêtre que dashboard.js#KPI_RECENT_WINDOW côté backend : le statut "hors objectif"
// (et le nombre mis en avant sur la carte) reflète les relevés RÉCENTS, pas toute la vie du
// KPI — une moyenne sur des années dilue une mauvaise tendance actuelle derrière de bonnes
// valeurs anciennes, ce qui rendait le statut silencieux sur des KPI pourtant mauvais en ce
// moment.
const KPI_RECENT_WINDOW = 6;

// Unités les plus utilisées parmi les ~130 modèles de KPI prêts à l'emploi
// (backend/src/services/moduleKpiSources.js) — "jours" et "%" en tête, puis le nom de
// l'élément compté (CAPA, réclamations...). Suggestions via <datalist> : le champ reste un
// simple texte libre, jamais une liste fermée — une unité absente d'ici doit rester saisissable.
const COMMON_KPI_UNITS = [
  'jours',
  '%',
  'heures',
  'minutes',
  'CAPA',
  'non-conformités',
  'réclamations',
  'risques',
  'fournisseurs',
  'documents',
  'actions',
  '/5',
  'points',
];

const KPI_SORT_OPTIONS = [
  { key: 'latest_date', label: 'dernière valeur' },
  { key: 'name', label: 'nom' },
];

const KPI_PAGE_SIZE = 25;

// Date de la dernière valeur enregistrée, quelle que soit la série — sert de tri par défaut
// (les KPI les plus récemment mis à jour en premier) sans dépendre d'un champ dédié côté API.
function getKpiLatestDate(kpi) {
  return kpi.records.reduce((latest, record) => (record.period_date > latest ? record.period_date : latest), '');
}

function getKpiSortValue(kpi, key) {
  if (key === 'latest_date') return getKpiLatestDate(kpi);
  return kpi.name?.toLowerCase() || '';
}

function getKpiOverviewStatus(kpi) {
  const configs = kpi.calculation_configs || [];
  if (configs.length > 1) {
    const statuses = configs.map((config) => {
      const values = (kpi.records || [])
        .filter((record) => record.config_id === config.id)
        .sort((a, b) => (a.period_date < b.period_date ? -1 : 1))
        .slice(-KPI_RECENT_WINDOW)
        .map((record) => record.value);
      const average = values.length > 0 ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)) : null;
      const settings = resolveSeriesSettings(kpi, config);
      return getKpiStatus(average, settings.target, settings.direction);
    });
    if (statuses.includes('bad')) return 'bad';
    if (statuses.includes('warning')) return 'warning';
    if (statuses.some((status) => status === 'good')) return 'good';
    return 'neutral';
  }
  const recentRecords = [...(kpi.records || [])]
    .sort((a, b) => (a.period_date < b.period_date ? -1 : 1))
    .slice(-KPI_RECENT_WINDOW);
  const averageValue =
    recentRecords.length > 0
      ? Number((recentRecords.reduce((sum, record) => sum + record.value, 0) / recentRecords.length).toFixed(2))
      : null;
  return getKpiStatus(averageValue, kpi.target, kpi.target_direction || 'min');
}

// Résumé affiché sur une ligne de la liste (page /kpis) : statut global, moyenne récente,
// mini-série pour la sparkline. La page dédiée (/kpis/:id) affiche le détail complet.
function getKpiOverviewSummary(kpi) {
  const configs = kpi.calculation_configs || [];
  const records = [...(kpi.records || [])].sort((a, b) => (a.period_date < b.period_date ? -1 : 1));
  const multiSeries = configs.length > 1;
  const recentRecords = records.slice(-KPI_RECENT_WINDOW);
  const average =
    !multiSeries && recentRecords.length > 0
      ? Number((recentRecords.reduce((sum, record) => sum + record.value, 0) / recentRecords.length).toFixed(2))
      : null;
  return {
    status: getKpiOverviewStatus(kpi),
    multiSeries,
    seriesCount: configs.length,
    average,
    recordCount: records.length,
    latestDate: records.length > 0 ? records[records.length - 1].period_date : null,
    sparkSeries: multiSeries ? null : records.slice(-12).map((record) => ({ value: record.value })),
  };
}

function formatDashboardDate(value) {
  if (!value) return 'Aucune valeur';
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function KpiDashboard({ kpis, canManage, onNewKpi, scopeLabel, folderCount }) {
  const statusCounts = kpis.reduce(
    (counts, kpi) => {
      counts.all += 1;
      counts[getKpiOverviewStatus(kpi)] += 1;
      return counts;
    },
    { all: 0, good: 0, warning: 0, bad: 0, neutral: 0 }
  );
  const scopedDashboard = useMemo(() => {
    if (!currentFolderId) {
      return { kpis: allTenantKpis, folderCount: allFolders.length };
    }

    const scopedFolderIds = new Set([currentFolderId]);
    let changed = true;
    while (changed) {
      changed = false;
      allFolders.forEach((folder) => {
        if (folder.parent_id && scopedFolderIds.has(folder.parent_id) && !scopedFolderIds.has(folder.id)) {
          scopedFolderIds.add(folder.id);
          changed = true;
        }
      });
    }

    return {
      kpis: allTenantKpis.filter((kpi) => kpi.folder_id && scopedFolderIds.has(kpi.folder_id)),
      folderCount: Math.max(0, scopedFolderIds.size - 1),
    };
  }, [allFolders, allTenantKpis, currentFolderId]);
  const withValues = kpis.filter((kpi) => (kpi.records || []).length > 0).length;
  const coverage = kpis.length > 0 ? Math.round((withValues / kpis.length) * 100) : 0;
  const recentKpis = [...kpis]
    .sort((a, b) => {
      const aDate = getKpiLatestDate(a);
      const bDate = getKpiLatestDate(b);
      return bDate.localeCompare(aDate);
    })
    .slice(0, 5);
  const chartData = [
    { name: 'Objectif atteint', value: statusCounts.good, fill: '#16a34a' },
    { name: 'À surveiller', value: statusCounts.warning, fill: '#d97706' },
    { name: 'Hors objectif', value: statusCounts.bad, fill: '#dc2626' },
    { name: 'Non évalués', value: statusCounts.neutral, fill: '#94a3b8' },
  ];
  const cards = [
    {
      label: 'KPI configurés',
      value: statusCounts.all,
      detail: scopeLabel
        ? `${coverage} % disposent d’une valeur · ${scopeLabel}`
        : `${coverage} % disposent d’une valeur`,
      icon: BarChart3,
      iconClass: 'bg-primary/10 text-primary',
    },
    {
      label: 'Objectifs atteints',
      value: statusCounts.good,
      detail: statusCounts.all ? `${Math.round((statusCounts.good / statusCounts.all) * 100)} % du portefeuille` : 'Aucun KPI',
      icon: CheckCircle2,
      iconClass: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'À surveiller',
      value: statusCounts.warning,
      detail: 'Tendance nécessitant un suivi',
      icon: AlertTriangle,
      iconClass: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Hors objectif',
      value: statusCounts.bad,
      detail: statusCounts.bad
        ? 'Action ou analyse recommandée'
        : folderCount > 0
          ? `${folderCount} dossier${folderCount > 1 ? 's' : ''} dans cette vue`
          : 'Aucun écart critique',
      icon: AlertCircle,
      iconClass: 'bg-red-50 text-red-600',
    },
  ];

  return (
    <section className="mt-5 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 sm:p-5" aria-labelledby="kpi-overview-title">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Pilotage</p>
          <h2 id="kpi-overview-title" className="mt-0.5 text-base font-semibold text-slate-900">
            {scopeLabel ? `Vue d’ensemble — ${scopeLabel}` : 'Vue d’ensemble globale'}
          </h2>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <article key={card.label} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.35)] transition-shadow hover:shadow-[0_12px_30px_-18px_rgba(15,23,42,0.45)]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-slate-500">{card.label}</p>
                  <p className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">{card.value}</p>
                </div>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.iconClass}`}>
                  <Icon size={18} aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 truncate text-xs text-slate-500">{card.detail}</p>
              {card.label === 'KPI configurés' && (
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${coverage}%` }} />
                </div>
              )}
            </article>
          );
        })}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <article className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.35)]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Répartition des KPI</h3>
            <span className="text-xs text-slate-400">{statusCounts.all} au total</span>
          </div>
          {statusCounts.all === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center text-center">
              <BarChart3 size={30} className="text-slate-300" />
              {canManage && (
                <button type="button" onClick={onNewKpi} className="mt-3 text-xs font-medium text-primary hover:underline">
                  Créer le premier KPI
                </button>
              )}
            </div>
          ) : (
            <div className="mt-2 h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 8, left: -28 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: MUTED_COLOR, fontSize: 10 }} interval={0} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: MUTED_COLOR, fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(value) => [`${value} KPI`, 'Nombre']} />
                  <Bar dataKey="value" radius={[5, 5, 0, 0]}>
                    {chartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        <article className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.35)]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Activité récente</h3>
            <span className="text-xs text-slate-400">Derniers relevés</span>
          </div>
          {recentKpis.length === 0 ? (
            <p className="mt-8 text-center text-sm text-slate-500">Aucun indicateur à afficher.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {recentKpis.map((kpi) => {
                const summary = getKpiOverviewSummary(kpi);
                const statusStyle = KPI_STATUS_STYLES[summary.status];
                return (
                  <li key={kpi.id}>
                    <Link to={`/kpis/${kpi.id}`} className="flex items-center gap-3 rounded-md py-2.5 transition-colors hover:bg-slate-50">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${summary.status === 'bad' ? 'bg-red-500' : summary.status === 'warning' ? 'bg-amber-500' : summary.status === 'good' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-700">{kpi.name}</span>
                        <span className="block text-xs text-slate-400">{formatDashboardDate(summary.latestDate)}</span>
                      </span>
                      {summary.average !== null && (
                        <span className="hidden text-sm font-semibold text-slate-700 sm:block">
                          {summary.average}{kpi.unit ? ` ${kpi.unit}` : ''}
                        </span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusStyle}`}>
                        {KPI_STATUS_LABELS[summary.status]}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </div>
    </section>
  );
}

const FREQUENCY_LABELS = {
  daily: 'Quotidien',
  weekly: 'Hebdomadaire',
  monthly: 'Mensuel',
  quarterly: 'Trimestriel',
  yearly: 'Annuel',
};

const SOURCE_LABELS = {
  manual: 'Saisie manuelle',
  import: 'Import',
};

const SOURCE_STYLES = {
  manual: 'bg-slate-100 text-slate-600',
  import: 'bg-blue-100 text-blue-700',
};

const CALC_TYPE_OPTIONS = [
  { value: 'ratio', label: 'Pourcentage (ex : % conforme)' },
  { value: 'sum', label: 'Somme' },
  { value: 'average', label: 'Moyenne' },
  { value: 'min', label: 'Minimum' },
  { value: 'max', label: 'Maximum' },
  { value: 'count', label: 'Nombre de lignes' },
  { value: 'count_grouped', label: 'Répartition par catégorie' },
];

const CALC_TYPE_LABELS = Object.fromEntries(CALC_TYPE_OPTIONS.map((option) => [option.value, option.label]));

const FILTER_OPERATOR_OPTIONS = [
  { value: 'equals', label: 'est égal à' },
  { value: 'not_equals', label: 'est différent de' },
  { value: 'contains', label: 'contient' },
  { value: 'not_contains', label: 'ne contient pas' },
  { value: 'greater_than', label: 'est supérieur à' },
  { value: 'greater_or_equal', label: 'est supérieur ou égal à' },
  { value: 'less_than', label: 'est inférieur à' },
  { value: 'less_or_equal', label: 'est inférieur ou égal à' },
  { value: 'is_empty', label: 'est vide' },
  { value: 'is_not_empty', label: "n'est pas vide" },
];

const OPERATORS_WITHOUT_VALUE = new Set(['is_empty', 'is_not_empty']);
const FILTER_OPERATOR_LABELS = Object.fromEntries(FILTER_OPERATOR_OPTIONS.map((o) => [o.value, o.label]));

function describeFiltersShort(filters, logic) {
  if (!filters || filters.length === 0) return null;
  const parts = filters.map((f) => {
    const opLabel = FILTER_OPERATOR_LABELS[f.operator] || f.operator;
    return OPERATORS_WITHOUT_VALUE.has(f.operator) ? `"${f.column}" ${opLabel}` : `"${f.column}" ${opLabel} "${f.value}"`;
  });
  return parts.join(logic === 'any' ? ' OU ' : ' ET ');
}

function isFilterComplete(filter) {
  if (!filter.column || !filter.operator) return false;
  if (OPERATORS_WITHOUT_VALUE.has(filter.operator)) return true;
  return filter.value !== undefined && filter.value !== null && filter.value !== '';
}

const TEMPLATE_HEADERS = ['Référence', 'Date', 'Série', 'Valeur', 'Commentaire'];

function buildTemplateRows() {
  const month = new Date().toISOString().slice(0, 7) + '-01';
  return [
    ['ITEM-001', month, 'Conforme', '1', 'Contrôle conforme'],
    ['ITEM-002', month, 'Non conforme', '1', 'Écart détecté'],
    ['ITEM-003', month, 'En cours', '1', 'Contrôle à terminer'],
    ['ITEM-004', month, 'Conforme', '1', 'Contrôle conforme'],
    ['ITEM-005', month, 'Non contrôlé', '1', 'À planifier'],
  ];
}

// Jetons reconnus comme valeur "positive"/"négative" d'une colonne binaire (conformité,
// oui/non...), pour deviner une recette de type ratio sans que l'utilisateur ait à tout
// configurer à la main quand son fichier a déjà cette forme la plus courante.
const POSITIVE_TOKENS = new Set(['conforme', 'oui', 'yes', 'ok', 'true', 'vrai', '1']);
const NEGATIVE_TOKENS = new Set(['non conforme', 'non-conforme', 'non_conforme', 'non', 'no', 'ko', 'false', 'faux', '0']);

function normalizeToken(value) {
  return String(value ?? '').trim().toLowerCase();
}

function isNumericValue(value) {
  if (value === null || value === undefined || value === '') return false;
  const str = String(value).trim().replace(',', '.');
  return str !== '' && !Number.isNaN(Number(str));
}

// Colonne "période" probable, repérée par son nom (date, mois, période, année...) plutôt
// que son contenu — plus fiable qu'analyser 5 lignes d'échantillon pour ça.
function looksLikePeriodColumnName(name) {
  const normalized = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
  return /date|periode|mois|annee|year|month/.test(normalized);
}

function detectPeriodColumn(columns) {
  return columns.find(looksLikePeriodColumnName) || '';
}

// Devine une recette de calcul plausible à partir des colonnes détectées et d'un échantillon
// de lignes — un point de départ à vérifier/ajuster, jamais appliqué sans que l'utilisateur
// ne voie et ne valide le formulaire pré-rempli.
function detectCalcSuggestion(columns, sampleRows, periodColumn) {
  const candidates = columns.filter((c) => c !== periodColumn);

  for (const column of candidates) {
    const values = sampleRows.map((row) => normalizeToken(row[column])).filter(Boolean);
    if (values.length === 0) continue;
    const distinct = new Set(values);
    const hasPositive = [...distinct].some((v) => POSITIVE_TOKENS.has(v));
    const allBinary = [...distinct].every((v) => POSITIVE_TOKENS.has(v) || NEGATIVE_TOKENS.has(v));
    if (hasPositive && allBinary) {
      const originalPositiveValue = sampleRows.map((row) => row[column]).find((v) => POSITIVE_TOKENS.has(normalizeToken(v)));
      return {
        label: String(originalPositiveValue),
        calc_type: 'ratio',
        filters: [{ column, operator: 'equals', value: String(originalPositiveValue) }],
        filter_logic: 'all',
      };
    }
  }

  for (const column of candidates) {
    const values = sampleRows.map((row) => row[column]).filter((v) => v !== null && v !== undefined && v !== '');
    if (values.length > 0 && values.every(isNumericValue)) {
      return { label: `Moyenne ${column}`, calc_type: 'average', source_column: column };
    }
  }

  return null;
}

const EMPTY_CONFIG_FORM = {
  label: '',
  calc_type: 'ratio',
  source_column: '',
  filters: [],
  filter_logic: 'all',
  group_by_column: '',
  period_column: '',
};

function configToForm(config) {
  return {
    label: config.label || '',
    calc_type: config.calc_type,
    source_column: config.source_column || '',
    filters: config.filters || [],
    filter_logic: config.filter_logic || 'all',
    group_by_column: config.group_by_column || '',
    period_column: config.period_column || '',
  };
}

// Une recette est "complète" côté client selon les mêmes règles que le backend
// (kpis.js POST .../series) — évite un aller-retour réseau pour un champ manquant évident,
// mais le backend reste la source de vérité en cas de désaccord.
function isConfigComplete(form) {
  if (!form.label.trim()) return false;
  if (form.filters.some((f) => !isFilterComplete(f))) return false;
  if (form.calc_type === 'ratio') return form.filters.length > 0;
  if (['sum', 'average', 'min', 'max'].includes(form.calc_type)) return Boolean(form.source_column);
  if (form.calc_type === 'count_grouped') return Boolean(form.group_by_column);
  return true; // count : les conditions restent optionnelles
}

// Détaille ce qui manque encore pour activer "Valider l'import" — un bouton désactivé sans
// aucune explication est une impasse pour l'utilisateur, donc on énumère explicitement les
// mêmes règles que isConfigComplete plutôt que de le laisser deviner.
function configIssues(form) {
  const issues = [];
  if (!form.label.trim()) {
    issues.push('le nom de la série est requis');
  }
  const incompleteCount = form.filters.filter((f) => !isFilterComplete(f)).length;
  if (incompleteCount > 0) {
    issues.push(`${incompleteCount} condition${incompleteCount > 1 ? 's' : ''} incomplète${incompleteCount > 1 ? 's' : ''} (colonne et valeur requises)`);
  }
  if (form.calc_type === 'ratio' && form.filters.length === 0) {
    issues.push('au moins une condition est requise pour un calcul en pourcentage');
  }
  if (['sum', 'average', 'min', 'max'].includes(form.calc_type) && !form.source_column) {
    issues.push('la colonne à calculer est requise');
  }
  if (form.calc_type === 'count_grouped' && !form.group_by_column) {
    issues.push('la colonne de regroupement est requise');
  }
  return issues;
}

// Nom de fichier sûr pour un téléchargement (évite les caractères qui posent problème
// selon l'OS/le navigateur dans le nom d'un KPI éventuellement accentué).
function sanitizeFilename(name) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_');
}

export function formatDate(dateStr) {
  return new Date(dateStr).toLocaleDateString('fr-FR');
}

// Format court de la période, adapté à la fréquence du KPI, pour l'axe X du graphique
// et l'en-tête du tableau d'historique.
function formatPeriodShort(dateStr, frequency) {
  const date = new Date(dateStr);
  switch (frequency) {
    case 'monthly':
      return date.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
    case 'quarterly':
      return `T${Math.floor(date.getMonth() / 3) + 1} ${date.getFullYear()}`;
    case 'yearly':
      return String(date.getFullYear());
    case 'weekly':
    case 'daily':
    default:
      return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
  }
}

// <input type="month"> attend "yyyy-MM", <input type="date"> attend "yyyy-MM-dd".
export function toInputPeriodValue(periodDate, frequency) {
  return frequency === 'monthly' ? periodDate.slice(0, 7) : periodDate;
}

// L'API attend toujours une date complète — un mois saisi est ramené à son 1er jour.
export function fromInputPeriodValue(inputValue, frequency) {
  return frequency === 'monthly' ? `${inputValue}-01` : inputValue;
}

// express-validator renvoie { error, details: [{ path, msg }] } sur un 400 —
// on le transforme en { [nomDuChamp]: message } pour l'afficher sous chaque champ.
function fieldErrorsFromResponse(err) {
  const details = err.response?.data?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(details.map((detail) => [detail.path, detail.msg]));
}

export function KpiFormModal({ kpi, folderId, categories, users, onClose, onSaved }) {
  const isEditing = Boolean(kpi);
  const [form, setForm] = useState({
    name: kpi?.name || '',
    unit: kpi?.unit || '',
    target: kpi?.target ?? '',
    target_direction: kpi?.target_direction || 'min',
    frequency: kpi?.frequency || '',
    calculation_type: kpi?.calculation_type || 'manual',
    category_id: kpi?.category_id || '',
    owner: kpi?.owner || '',
  });
  const [isPrivate, setIsPrivate] = useState(Boolean(kpi?.is_private_to_me));
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const hasTarget = form.target !== '';

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function inputClassName(field) {
    return `w-full rounded-md border px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary ${
      fieldErrors[field] ? 'border-red-300' : 'border-slate-300'
    }`;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    setSubmitting(true);

    let categoryId = form.category_id || null;
    if (isPrivate) {
      try {
        categoryId = await resolvePersonalCategoryId('kpi');
      } catch {
        setError('Impossible de préparer la visibilité personnelle.');
        setSubmitting(false);
        return;
      }
    }

    const payload = {
      name: form.name,
      unit: form.unit || null,
      target: hasTarget ? Number(form.target) : null,
      // target_direction est NOT NULL en base : on ne l'envoie que si une cible existe,
      // jamais explicitement à null (sinon la mise à jour échouerait).
      target_direction: hasTarget ? form.target_direction : undefined,
      frequency: form.frequency || null,
      calculation_type: form.calculation_type,
      category_id: categoryId,
      owner: form.owner || null,
    };
    // Le déplacement d'un KPI existant passe par l'action dédiée "Déplacer" (menu de la
    // carte), pas par ce formulaire — seule la création place le KPI dans le dossier
    // actuellement parcouru.
    if (!isEditing) {
      payload.folder_id = folderId || null;
    }

    // onSaved() volontairement hors du try : un bug dans le handler du parent (ex. state React
    // mal câblé) ne doit jamais se faire passer pour un échec de l'appel API — c'est exactement
    // ce qui s'est produit avec un setHasAnyKpi orphelin qui affichait "Impossible de créer le
    // KPI." alors que la création avait réussi.
    let response;
    try {
      response = isEditing ? await api.patch(`/kpis/${kpi.id}`, payload) : await api.post('/kpis', payload);
    } catch (err) {
      setFieldErrors(fieldErrorsFromResponse(err));
      setError(err.response?.data?.error || `Impossible ${isEditing ? 'de modifier' : 'de créer'} le KPI.`);
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    onSaved(response.data, isEditing);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="max-h-[90vh] w-full overflow-y-auto overflow-x-hidden rounded-t-xl bg-white p-5 sm:max-w-md sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{isEditing ? 'Modifier le KPI' : 'Nouveau KPI'}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {error && (
          <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Nom</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => updateField('name', e.target.value)}
              className={inputClassName('name')}
            />
            {fieldErrors.name && <p className="mt-1 text-xs text-red-600">{fieldErrors.name}</p>}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Mode de calcul</label>
            <select
              value={form.calculation_type}
              onChange={(e) => updateField('calculation_type', e.target.value)}
              className={inputClassName('calculation_type')}
            >
              <option value="manual">Saisie manuelle</option>
              <option value="import">Calculé depuis un fichier importé</option>
            </select>
            <p className="mt-1 text-xs text-slate-400">
              {form.calculation_type === 'import'
                ? "La valeur est calculée automatiquement à partir d'un fichier importé (CSV ou Excel), selon une recette configurable (pourcentage, somme, moyenne, comptage, répartition...)."
                : 'Une valeur unique est saisie directement pour chaque période.'}
            </p>
            {fieldErrors.calculation_type && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.calculation_type}</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Unité</label>
            <input
              type="text"
              list="kpi-unit-suggestions"
              placeholder="jours, %, heures..."
              value={form.unit}
              onChange={(e) => updateField('unit', e.target.value)}
              className={inputClassName('unit')}
            />
            <datalist id="kpi-unit-suggestions">
              {COMMON_KPI_UNITS.map((unit) => (
                <option key={unit} value={unit} />
              ))}
            </datalist>
            {fieldErrors.unit && <p className="mt-1 text-xs text-red-600">{fieldErrors.unit}</p>}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Objectif / cible</label>
            <input
              type="number"
              step="any"
              value={form.target}
              onChange={(e) => updateField('target', e.target.value)}
              className={inputClassName('target')}
            />
            {fieldErrors.target && <p className="mt-1 text-xs text-red-600">{fieldErrors.target}</p>}
          </div>

          {hasTarget && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Sens de l'objectif</label>
              <select
                value={form.target_direction}
                onChange={(e) => updateField('target_direction', e.target.value)}
                className={inputClassName('target_direction')}
              >
                <option value="min">Plus haut, mieux c'est</option>
                <option value="max">Plus bas, mieux c'est</option>
              </select>
              <p className="mt-1 text-xs text-slate-400">
                {form.target_direction === 'max' ? 'Ex : taux de retour.' : 'Ex : taux de service.'}
              </p>
              {fieldErrors.target_direction && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.target_direction}</p>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Fréquence</label>
            <select
              value={form.frequency}
              onChange={(e) => updateField('frequency', e.target.value)}
              className={inputClassName('frequency')}
            >
              <option value="">Non définie</option>
              {Object.entries(FREQUENCY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {fieldErrors.frequency && <p className="mt-1 text-xs text-red-600">{fieldErrors.frequency}</p>}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Responsable</label>
            <select value={form.owner} onChange={(e) => updateField('owner', e.target.value)} className={inputClassName('owner')}>
              <option value="">Non désigné</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.full_name}
                </option>
              ))}
            </select>
            {fieldErrors.owner && <p className="mt-1 text-xs text-red-600">{fieldErrors.owner}</p>}
          </div>

          <CategoryVisibilityField
            categories={categories}
            categoryId={form.category_id}
            onCategoryIdChange={(value) => updateField('category_id', value)}
            isPrivate={isPrivate}
            onIsPrivateChange={setIsPrivate}
          />
          {fieldErrors.category_id && <p className="text-xs text-red-600">{fieldErrors.category_id}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
          >
            {submitting ? 'Enregistrement...' : isEditing ? 'Enregistrer' : 'Créer le KPI'}
          </button>
        </form>
      </div>
    </div>
  );
}

// Sert à la fois la saisie d'une nouvelle valeur et la modification d'une valeur
// existante (depuis l'historique, ou après un conflit de période en création).
export function RecordModal({ kpi, record, onClose, onSaved }) {
  const [activeRecord, setActiveRecord] = useState(record);
  const isEditing = Boolean(activeRecord);
  const inputType = kpi.frequency === 'monthly' ? 'month' : 'date';
  // Uniquement les séries manuelles (calc_type 'manual') : une série de calcul importée n'a
  // pas vocation à recevoir une valeur saisie à la main par-dessus son pipeline d'import.
  const seriesOptions = (kpi.calculation_configs || []).filter((c) => c.calc_type === 'manual');

  const [periodDate, setPeriodDate] = useState(
    toInputPeriodValue(record?.period_date || new Date().toISOString().slice(0, 10), kpi.frequency)
  );
  const [value, setValue] = useState(record ? String(record.value) : '');
  const [comment, setComment] = useState(record?.comment || '');
  const [configId, setConfigId] = useState(record?.config_id || '');
  const [error, setError] = useState('');
  const [showConflictAction, setShowConflictAction] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Plage horaire (début/fin) plutôt que saisir directement le nombre d'heures — utile pour
  // un KPI de type "temps de réponse/traitement" où on connaît les deux horodatages mais pas
  // la durée elle-même. Simple aide à la saisie : seule la valeur calculée (value, en heures)
  // est enregistrée, la plage elle-même n'est jamais persistée (pas de colonnes dédiées sur
  // kpi_records) — en édition, le début/fin repartent donc vides plutôt que reconstitués.
  // Proposé uniquement quand l'unité du KPI est "heures".
  // Unité de la série choisie quand le KPI en porte plusieurs (chacune peut avoir la sienne, voir
  // lib/kpiSeriesSettings.js) ; celle du KPI sinon.
  const allConfigs = kpi.calculation_configs || [];
  const valueUnit =
    configId && allConfigs.length > 1 ? resolveSeriesSettings(kpi, allConfigs.find((c) => c.id === configId)).unit : kpi.unit || '';
  const isHoursUnit = valueUnit.trim().toLowerCase() === 'heures';
  const [entryMode, setEntryMode] = useState('direct');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const rangeDiffHours =
    rangeStart && rangeEnd ? (new Date(rangeEnd).getTime() - new Date(rangeStart).getTime()) / (1000 * 60 * 60) : null;

  useEffect(() => {
    if (entryMode === 'range' && rangeDiffHours !== null && rangeDiffHours >= 0) {
      setValue(rangeDiffHours.toFixed(2));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryMode, rangeDiffHours]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setShowConflictAction(false);

    if (entryMode === 'range' && (rangeDiffHours === null || rangeDiffHours < 0)) {
      setError(rangeDiffHours === null ? 'Choisis un début et une fin pour calculer la durée.' : 'La fin doit être après le début.');
      return;
    }

    setSubmitting(true);

    const payload = {
      period_date: fromInputPeriodValue(periodDate, kpi.frequency),
      value: Number(value),
      comment: comment || null,
      config_id: configId || activeRecord?.config_id || undefined,
    };

    // onSaved() hors du try, même raison qu'ailleurs dans ce fichier : un bug du handler
    // parent ne doit jamais être rapporté comme un échec de l'appel API.
    let response;
    try {
      response = isEditing
        ? await api.patch(`/kpis/${kpi.id}/records/${activeRecord.id}`, payload)
        : await api.post(`/kpis/${kpi.id}/records`, payload);
    } catch (err) {
      if (!isEditing && err.response?.status === 409) {
        setError('Une valeur existe déjà pour cette période et cette série.');
        setShowConflictAction(true);
      } else {
        setError(err.response?.data?.error || `Impossible ${isEditing ? 'de modifier' : "d'enregistrer"} cette valeur.`);
      }
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    onSaved(response.data, isEditing);
  }

  function handleSwitchToEdit() {
    const targetPeriod = fromInputPeriodValue(periodDate, kpi.frequency);
    const existing = kpi.records.find((r) => r.period_date === targetPeriod && (r.config_id || '') === (configId || ''));
    if (!existing) return;

    setActiveRecord(existing);
    setValue(String(existing.value));
    setComment(existing.comment || '');
    setError('');
    setShowConflictAction(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full rounded-t-xl bg-white p-5 sm:max-w-md sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{isEditing ? 'Modifier la valeur' : 'Nouvelle valeur'}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        <p className="mb-4 text-sm text-slate-500">{kpi.name}</p>

        {error && (
          <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
            <p>{error}</p>
            {showConflictAction && (
              <button
                type="button"
                onClick={handleSwitchToEdit}
                className="mt-2 font-medium text-red-700 underline hover:text-red-800"
              >
                Modifier la valeur existante pour cette période
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {(isEditing ? allConfigs.length > 0 : seriesOptions.length > 0) && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Série</label>
              <select
                required
                disabled={isEditing}
                value={configId || activeRecord?.config_id || ''}
                onChange={(e) => setConfigId(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary disabled:bg-slate-50 disabled:text-slate-500"
              >
                <option value="">Choisir une série</option>
                {(isEditing ? allConfigs : seriesOptions).map((series) => (
                  <option key={series.id} value={series.id}>
                    {series.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Période</label>
            <input
              type={inputType}
              required
              disabled={isEditing}
              value={periodDate}
              onChange={(e) => setPeriodDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-sm font-medium text-slate-700">Valeur {valueUnit ? `(${valueUnit})` : ''}</label>
              {isHoursUnit && (
                <div className="flex overflow-hidden rounded-md border border-slate-300 text-xs">
                  <button
                    type="button"
                    onClick={() => setEntryMode('direct')}
                    className={`px-2 py-1 font-medium transition-colors ${
                      entryMode === 'direct' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Saisie directe
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode('range')}
                    className={`px-2 py-1 font-medium transition-colors ${
                      entryMode === 'range' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Plage horaire
                  </button>
                </div>
              )}
            </div>

            {isHoursUnit && entryMode === 'range' ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">Début</label>
                    <input
                      type="datetime-local"
                      value={rangeStart}
                      onChange={(e) => setRangeStart(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-2 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">Fin</label>
                    <input
                      type="datetime-local"
                      value={rangeEnd}
                      onChange={(e) => setRangeEnd(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-2 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                    />
                  </div>
                </div>
                <p className={`text-xs ${rangeDiffHours !== null && rangeDiffHours < 0 ? 'text-red-600' : 'text-slate-500'}`}>
                  {rangeDiffHours === null
                    ? 'Choisis un début et une fin pour calculer la durée.'
                    : rangeDiffHours < 0
                      ? 'La fin doit être après le début.'
                      : `Durée calculée : ${rangeDiffHours.toFixed(2)} heures`}
                </p>
              </div>
            ) : (
              <input
                type="number"
                step="any"
                required
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
              />
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Commentaire</label>
            <AutoTextarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
          >
            {submitting ? 'Enregistrement...' : isEditing ? 'Enregistrer' : 'Ajouter'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function BulkRecordModal({ kpi, onClose, onSaved }) {
  const [rows, setRows] = useState([{ period: '', value: '', comment: '' }]);
  const [activeCell, setActiveCell] = useState({ row: 0, column: 0 });
  const [configId, setConfigId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const seriesOptions = (kpi.calculation_configs || []).filter((config) => config.calc_type === 'manual');

  function parseBulkDate(value) {
    const raw = String(value || '').trim();
    const frenchDate = raw.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/);
    if (frenchDate) {
      const [, day, month, year] = frenchDate;
      return `${year}-${month}-${day}`;
    }
    const isoDate = raw.match(/^\d{4}-\d{2}-\d{2}$/);
    if (isoDate) return raw;
    const frenchMonth = raw.match(/^(\d{2})[-/](\d{4})$/);
    if (frenchMonth && kpi.frequency === 'monthly') return `${frenchMonth[2]}-${frenchMonth[1]}-01`;
    const isoMonth = raw.match(/^\d{4}-\d{2}$/);
    if (isoMonth && kpi.frequency === 'monthly') return `${raw}-01`;
    return '';
  }

  function parsePastedMatrix(text) {
    const lines = text.replace(/\r/g, '').split('\n').filter((line) => line.length > 0);
    if (lines.length === 0) return [];
    const cells = lines.map((line) => (line.includes('\t') ? line.split('\t') : [line]));
    const first = cells[0].map((cell) => cell.toLowerCase());
    const hasHeader = first.some((cell) => ['date', 'période', 'periode', 'valeur', 'value', 'commentaire', 'comment'].includes(cell));
    return hasHeader ? cells.slice(1) : cells;
  }

  function updateRow(index, patch) {
    setRows((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  }

  function handlePaste(event) {
    const matrix = parsePastedMatrix(event.clipboardData.getData('text'));
    if (matrix.length === 0) return;
    event.preventDefault();
    const start = activeCell;
    const isSingleColumn = matrix.every((row) => row.length === 1);
    const startColumn = start.column;
    setRows((current) => {
      const next = [...current];
      matrix.forEach((cells, rowOffset) => {
        const rowIndex = start.row + rowOffset;
        while (next.length <= rowIndex) next.push({ period: '', value: '', comment: '' });
        const row = { ...next[rowIndex] };
        const values = isSingleColumn ? [cells[0]] : cells.slice(0, 3);
        values.forEach((value, columnOffset) => {
          const column = startColumn + columnOffset;
          if (column === 0) row.period = value.trim();
          if (column === 1) row.value = value.trim();
          if (column === 2) row.comment = value;
        });
        next[rowIndex] = row;
      });
      return next;
    });
  }

  const parsedRows = rows.map((row) => ({ period_date: parseBulkDate(row.period), value: row.value, comment: row.comment }));

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    const records = parsedRows.map((row) => ({ ...row, config_id: configId || undefined }));
    const invalidIndex = records.findIndex((row) => !row.period_date || row.value === '' || Number.isNaN(Number(String(row.value).replace(',', '.'))));
    if (invalidIndex >= 0) {
      setError(`La ligne ${invalidIndex + 1} doit contenir une période et une valeur numérique.`);
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.post(`/kpis/${kpi.id}/records/bulk`, { records: records.map((row) => ({ ...row, value: Number(String(row.value).replace(',', '.')) })) });
      onSaved(data.records || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible d’enregistrer les valeurs collées.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-xl bg-white p-5 sm:max-w-2xl sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div><h2 className="text-lg font-semibold text-slate-900">Saisie en masse</h2><p className="text-sm text-slate-500">{kpi.name}</p></div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700"><X size={20} /></button>
        </div>
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-3 text-xs text-blue-800">
          <p className="font-semibold">Format à coller depuis Excel</p>
          <p className="mt-1"><strong>Date</strong> : JJ-MM-AAAA · <strong>Valeur</strong> : nombre dans l’unité du KPI{kpi.unit ? ` (${kpi.unit})` : ''} · <strong>Commentaire</strong> : facultatif.</p>
          <p className="mt-1 font-mono">24-09-2026&nbsp;&nbsp;&nbsp;84&nbsp;&nbsp;&nbsp;Contrôle mensuel</p>
          {kpi.frequency === 'monthly' && <p className="mt-1">Pour un KPI mensuel, le jour est accepté mais seul le mois est conservé.</p>}
        </div>
        {seriesOptions.length > 0 && <label className="mt-4 block text-sm font-medium text-slate-700">Série<select value={configId} onChange={(event) => setConfigId(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm"><option value="">Choisir une série</option>{seriesOptions.map((series) => <option key={series.id} value={series.id}>{series.label}</option>)}</select></label>}
        <div onPaste={handlePaste} className="mt-4 overflow-auto rounded border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500"><tr><th className="px-2 py-2">Date (JJ-MM-AAAA)</th><th className="px-2 py-2">Valeur {kpi.unit ? `(${kpi.unit})` : ''}</th><th className="px-2 py-2">Commentaire (facultatif)</th><th className="px-2 py-2" /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, index) => {
                const parsed = parsedRows[index];
                const invalid = row.period && !parsed.period_date || row.value && Number.isNaN(Number(String(row.value).replace(',', '.')));
                return <tr key={index} className={invalid ? 'bg-red-50' : ''}><td className="p-1"><input value={row.period} onFocus={() => setActiveCell({ row: index, column: 0 })} onChange={(event) => updateRow(index, { period: event.target.value })} placeholder="24-09-2026" className="w-36 rounded border border-slate-200 px-2 py-1.5 text-xs" /></td><td className="p-1"><input value={row.value} onFocus={() => setActiveCell({ row: index, column: 1 })} onChange={(event) => updateRow(index, { value: event.target.value })} placeholder="84" className="w-24 rounded border border-slate-200 px-2 py-1.5 text-xs" /></td><td className="p-1"><input value={row.comment} onFocus={() => setActiveCell({ row: index, column: 2 })} onChange={(event) => updateRow(index, { comment: event.target.value })} placeholder="Commentaire" className="min-w-48 rounded border border-slate-200 px-2 py-1.5 text-xs" /></td><td className="p-1"><button type="button" onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))} aria-label="Supprimer la ligne" className="px-2 py-1 text-slate-400 hover:text-red-600">×</button></td></tr>;
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-2 flex items-center justify-between"><p className="text-xs text-slate-500">{parsedRows.length} ligne{parsedRows.length > 1 ? 's' : ''} · Colle directement depuis Excel dans le tableau.</p><button type="button" onClick={() => setRows((current) => [...current, { period: '', value: '', comment: '' }])} className="text-xs font-medium text-primary hover:underline">+ Ajouter une ligne</button></div>
        {error && <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <button type="button" onClick={handleSubmit} disabled={saving || parsedRows.length === 0} className="mt-4 w-full rounded-md bg-primary py-3 font-medium text-white hover:bg-primary-700 disabled:opacity-60">{saving ? 'Enregistrement…' : `Enregistrer ${parsedRows.length || ''} valeur${parsedRows.length > 1 ? 's' : ''}`}</button>
      </div>
    </div>
  );
}

function SourceBadge({ source }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${SOURCE_STYLES[source] || SOURCE_STYLES.manual}`}
    >
      {SOURCE_LABELS[source] || source}
    </span>
  );
}

function getRecordSortValue(record, key) {
  if (key === 'recorded_by') return record.recorded_by_user?.full_name || '';
  if (key === 'source') return SOURCE_LABELS[record.source] || record.source || '';
  if (key === 'comment') return record.comment || '';
  if (key === 'value') return typeof record.value === 'number' ? record.value : Number(record.value) || 0;
  return record[key];
}

function exportKpiHistoryXlsx(kpi, chartType) {
  return getXlsxDownload(
    `/kpis/${kpi.id}/records/export-xlsx`,
    { chartType: chartType || 'line' },
    `${sanitizeFilename(kpi.name)}-tableur-historique-${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

function RecordHistoryTable({ kpi, canManage, onEditRecord, onDeleteRecord, chartType = 'line', refreshKey = 0 }) {
  const [history, setHistory] = useState(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyError, setHistoryError] = useState('');
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [multiSortKey, setMultiSortKey] = useState('period');
  const [multiDirection, setMultiDirection] = useState('asc');
  const historyPageSize = 50;
  useEffect(() => {
    let cancelled = false;
    setHistoryError('');
    api.get(`/kpis/${kpi.id}/records`, { params: { page: historyPage, limit: historyPageSize, grouped: (kpi.calculation_configs || []).length > 1 } })
      .then(({ data }) => { if (!cancelled) setHistory(data); })
      .catch(() => { if (!cancelled) setHistoryError("Impossible de charger l'historique."); });
    return () => { cancelled = true; };
    // refreshKey : la page dédiée (toujours table ouverte) le bump à chaque mutation de relevé
    // pour re-synchroniser cette copie serveur — sinon la table resterait figée après saisie.
  }, [kpi.id, historyPage, refreshKey]);

  async function handleExportXlsx() {
    setHistoryError('');
    setExportingXlsx(true);
    try {
      await exportKpiHistoryXlsx(kpi, chartType);
    } catch {
      setHistoryError("Impossible d'exporter l'historique vers Excel.");
    } finally {
      setExportingXlsx(false);
    }
  }

  const isImportBased = kpi.calculation_type === 'import';
  const seriesConfigs = kpi.calculation_configs || [];
  const showSeriesColumn = seriesConfigs.length > 1;
  const labelByConfigId = Object.fromEntries(seriesConfigs.map((c) => [c.id, c.label]));
  const configById = new Map(seriesConfigs.map((c) => [c.id, c]));
  // Unité de la série du relevé quand le KPI en a plusieurs, celle du KPI sinon.
  const unitForRecord = (record) =>
    record.config_id && showSeriesColumn ? resolveSeriesSettings(kpi, configById.get(record.config_id)).unit : kpi.unit || '';
  const { sorted: records, sortKey, direction, toggleSort } = useSort(
    history?.items || [],
    getRecordSortValue,
    'period_date',
    'asc'
  );
  const seriesColumns = seriesConfigs.map((config) => ({
    id: config.id,
    label: config.label,
    unit: resolveSeriesSettings(kpi, config).unit,
  }));

  // Détecte s'il existe des relevés orphelins (config_id = null) sur ce KPI multi-séries
  const hasOrphanManualRecords = useMemo(() => {
    return (records || []).some((r) => r.config_id == null);
  }, [records]);

  const displaySeriesColumns = useMemo(() => {
    if (!hasOrphanManualRecords) return seriesColumns;
    return [
      ...seriesColumns,
      {
        id: '__manual__',
        label: 'Valeur manuelle',
        unit: kpi.unit || '',
        isOrphan: true,
      },
    ];
  }, [seriesColumns, hasOrphanManualRecords, kpi.unit]);

  const recordsByPeriod = useMemo(() => {
    return [...(records || []).reduce((groups, record) => {
      if (!groups.has(record.period_date)) groups.set(record.period_date, []);
      groups.get(record.period_date).push(record);
      return groups;
    }, new Map())].map(([period, periodRecords]) => ({ period, records: periodRecords }));
  }, [records]);

  function handleToggleMultiSort(key) {
    if (multiSortKey === key) {
      setMultiDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setMultiSortKey(key);
      setMultiDirection('asc');
    }
  }

  const sortedRecordsByPeriod = useMemo(() => {
    const list = [...recordsByPeriod];
    list.sort((a, b) => {
      let valA, valB;
      if (multiSortKey === 'period') {
        valA = a.period;
        valB = b.period;
      } else if (multiSortKey === '__manual__') {
        const recA = a.records.find((item) => item.config_id == null);
        const recB = b.records.find((item) => item.config_id == null);
        valA = recA ? recA.value : null;
        valB = recB ? recB.value : null;
      } else {
        const recA = a.records.find((item) => item.config_id === multiSortKey);
        const recB = b.records.find((item) => item.config_id === multiSortKey);
        valA = recA ? recA.value : null;
        valB = recB ? recB.value : null;
      }
      if (valA == null && valB == null) return 0;
      if (valA == null) return 1;
      if (valB == null) return -1;
      if (typeof valA === 'number' && typeof valB === 'number') {
        return multiDirection === 'asc' ? valA - valB : valB - valA;
      }
      const cmp = String(valA).localeCompare(String(valB), 'fr', { numeric: true });
      return multiDirection === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [recordsByPeriod, multiSortKey, multiDirection]);

  if (historyError) return <p className="py-3 text-sm text-red-600">{historyError}</p>;
  if (!history) return <p className="py-3 text-sm text-slate-400">Chargement de l’historique…</p>;
  if (records.length === 0) {
    return <p className="py-3 text-sm text-slate-400">Aucune valeur enregistrée.</p>;
  }

  return (
    <div className="rounded-lg border border-slate-300 bg-white shadow-sm">
      {/* Barre d'état style tableur Excel */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100/90 px-3 py-1.5 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
            <span className="flex h-4 w-4 items-center justify-center rounded bg-emerald-600 text-[10px] font-bold text-white">
              X
            </span>
            Tableur historique
          </span>
          <button
            type="button"
            onClick={handleExportXlsx}
            disabled={exportingXlsx}
            className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-0.5 text-xs font-medium text-emerald-700 shadow-2xs transition-colors hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-50"
            title="Exporter tout l'historique avec un graphique Excel modifiable"
          >
            <FileSpreadsheet size={13} className="text-emerald-600" />
            <span>{exportingXlsx ? 'Exportation…' : 'Excel avec graphique'}</span>
          </button>
          <span className="text-slate-400">|</span>
          <span className="text-slate-500 font-mono">
            {records.length} relevé{records.length > 1 ? 's' : ''}
          </span>
        </div>
        <div className="text-[11px] text-slate-400">
          Page {historyPage} / {history.pagination.total_pages || 1}
        </div>
      </div>
      <p className="border-b border-slate-200 px-3 py-2 text-xs text-slate-600">
        L’export Excel contient tous les relevés, toutes les pages et un graphique modifiable.
      </p>

      <div className="max-h-[500px] overflow-auto">
        {showSeriesColumn ? (
          <table className="w-full min-w-[760px] border-collapse font-sans text-xs">
            <thead>
              {/* Ligne repère colonnes A, B, C... façon Excel */}
              <tr className="border-b border-slate-300 bg-slate-200/90 text-[10px] font-semibold text-slate-500">
                <th className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center">#</th>
                <th className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-3 py-1 text-center">A</th>
                {displaySeriesColumns.map((series, idx) => (
                  <th key={series.id} className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-3 py-1 text-center last:border-r-0">
                    {String.fromCharCode(66 + idx)}
                  </th>
                ))}
              </tr>
              {/* Ligne des désignations des séries figée au défilement */}
              <tr className="border-b border-slate-300 bg-slate-100 text-slate-700">
                <th className="sticky top-6 z-20 w-12 border-b border-r border-slate-300 bg-slate-200/70 px-2 py-2 text-center font-semibold text-slate-600 shadow-[0_1px_0_0_#cbd5e1]">
                  <button
                    type="button"
                    onClick={() => handleToggleMultiSort('period')}
                    className="mx-auto flex items-center justify-center gap-0.5 text-slate-600 hover:text-primary"
                    title="Trier par ligne"
                  >
                    <span>Ligne</span>
                  </button>
                </th>
                <th className="sticky top-6 z-20 border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold shadow-[0_1px_0_0_#cbd5e1]">
                  <button
                    type="button"
                    onClick={() => handleToggleMultiSort('period')}
                    className="flex items-center gap-1 font-semibold text-slate-700 hover:text-primary"
                    title="Trier par période"
                  >
                    <span>Période</span>
                    {multiSortKey === 'period' ? (
                      multiDirection === 'asc' ? <ChevronUp size={13} className="text-primary" /> : <ChevronDown size={13} className="text-primary" />
                    ) : (
                      <ChevronsUpDown size={13} className="text-slate-400" />
                    )}
                  </button>
                </th>
                {displaySeriesColumns.map((series) => (
                  <th key={series.id} className={`sticky top-6 z-20 border-b border-r border-slate-300 px-3 py-2 text-left font-semibold last:border-r-0 shadow-[0_1px_0_0_#cbd5e1] ${series.isOrphan ? 'bg-amber-50/90 text-amber-900' : 'bg-slate-100 text-slate-700'}`}>
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleMultiSort(series.id)}
                        className="flex items-center gap-1 font-semibold hover:text-primary"
                        title={`Trier par ${series.label}`}
                      >
                        <span>{series.label}</span>
                        {multiSortKey === series.id ? (
                          multiDirection === 'asc' ? <ChevronUp size={13} className="text-primary" /> : <ChevronDown size={13} className="text-primary" />
                        ) : (
                          <ChevronsUpDown size={13} className="text-slate-400" />
                        )}
                      </button>
                      <span className="rounded bg-slate-200/80 px-1 py-0.5 text-[10px] font-normal text-slate-600">
                        {series.unit || '—'}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sortedRecordsByPeriod.map(({ period, records: periodRecords }, rowIdx) => (
                <tr key={period} className="hover:bg-emerald-50/40 odd:bg-slate-50/40">
                  <td className="w-12 border-r border-slate-200 bg-slate-100/70 px-2 py-2 text-center font-mono text-[11px] text-slate-400">
                    {rowIdx + 1}
                  </td>
                  <td className="whitespace-nowrap border-r border-slate-200 px-3 py-2 font-mono text-slate-700">
                    {formatDate(period)}
                  </td>
                  {displaySeriesColumns.map((series) => {
                    const record = series.isOrphan
                      ? periodRecords.find((item) => item.config_id == null)
                      : periodRecords.find((item) => item.config_id === series.id);
                    return (
                      <td key={series.id} className="border-r border-slate-200 px-3 py-2 align-top text-slate-800 last:border-r-0">
                        {record ? (
                          <div className={`rounded border p-2 shadow-xs space-y-1 ${series.isOrphan ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200/80 bg-white'}`}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-900">
                                {record.value} {series.unit}
                              </span>
                              {canManage && (
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => onEditRecord(record)}
                                    aria-label={`Modifier ${series.label}`}
                                    title="Modifier cette valeur"
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-primary"
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteRecord(record)}
                                    aria-label={`Supprimer ${series.label}`}
                                    title="Supprimer cette valeur"
                                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              )}
                            </div>
                            {isImportBased && (
                              <div>
                                <SourceBadge source={record.source} />
                              </div>
                            )}
                            {record.comment && (
                              <p className="border-l-2 border-emerald-400 pl-1.5 text-[11px] text-slate-500">
                                {record.comment}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="flex h-full min-h-[38px] items-center justify-center font-mono text-slate-300">
                            —
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[620px] border-collapse font-sans text-xs">
            <thead>
              {/* Ligne repère colonnes A, B, C, D... style Excel */}
              <tr className="border-b border-slate-300 bg-slate-200/90 text-[10px] font-semibold text-slate-500">
                <th className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center">#</th>
                <th className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-3 py-1 text-center">A</th>
                {showSeriesColumn && <th className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-3 py-1 text-center">B</th>}
                <th className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-3 py-1 text-center">{showSeriesColumn ? 'C' : 'B'}</th>
                {isImportBased && (
                  <th className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-3 py-1 text-center">{showSeriesColumn ? 'D' : 'C'}</th>
                )}
                <th className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-3 py-1 text-center">
                  {showSeriesColumn ? (isImportBased ? 'E' : 'D') : isImportBased ? 'D' : 'C'}
                </th>
                <th className="sticky top-0 z-20 h-6 border-b border-r border-slate-300 bg-slate-200 px-3 py-1 text-center">
                  {showSeriesColumn ? (isImportBased ? 'F' : 'E') : isImportBased ? 'E' : 'D'}
                </th>
                {canManage && <th className="sticky top-0 z-20 h-6 border-b border-slate-300 bg-slate-200 px-3 py-1 text-center">Actions</th>}
              </tr>
              {/* Ligne des désignations figée au défilement avec boutons de tri */}
              <tr className="border-b border-slate-300 bg-slate-100 text-slate-700">
                <th className="sticky top-6 z-20 w-12 border-b border-r border-slate-300 bg-slate-200/70 px-2 py-2 text-center font-semibold text-slate-600 shadow-[0_1px_0_0_#cbd5e1]">
                  <button
                    type="button"
                    onClick={() => toggleSort('period_date')}
                    className="mx-auto flex items-center justify-center gap-0.5 text-slate-600 hover:text-primary"
                    title="Trier par ligne"
                  >
                    <span>Ligne</span>
                  </button>
                </th>
                <SortableTh
                  label="Période"
                  sortKey="period_date"
                  activeKey={sortKey}
                  direction={direction}
                  onSort={toggleSort}
                  className="sticky top-6 z-20 border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold shadow-[0_1px_0_0_#cbd5e1]"
                />
                {showSeriesColumn && (
                  <th className="sticky top-6 z-20 border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold shadow-[0_1px_0_0_#cbd5e1]">
                    Série
                  </th>
                )}
                <SortableTh
                  label="Valeur"
                  sortKey="value"
                  activeKey={sortKey}
                  direction={direction}
                  onSort={toggleSort}
                  className="sticky top-6 z-20 border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-right font-semibold shadow-[0_1px_0_0_#cbd5e1]"
                  align="right"
                />
                {isImportBased && (
                  <SortableTh
                    label="Source"
                    sortKey="source"
                    activeKey={sortKey}
                    direction={direction}
                    onSort={toggleSort}
                    className="sticky top-6 z-20 border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold shadow-[0_1px_0_0_#cbd5e1]"
                  />
                )}
                <SortableTh
                  label="Commentaire"
                  sortKey="comment"
                  activeKey={sortKey}
                  direction={direction}
                  onSort={toggleSort}
                  className="sticky top-6 z-20 border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold shadow-[0_1px_0_0_#cbd5e1]"
                />
                <SortableTh
                  label="Saisi par"
                  sortKey="recorded_by"
                  activeKey={sortKey}
                  direction={direction}
                  onSort={toggleSort}
                  className="sticky top-6 z-20 border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold shadow-[0_1px_0_0_#cbd5e1]"
                />
                {canManage && (
                  <th className="sticky top-6 z-20 border-b border-slate-300 bg-slate-100 px-3 py-2 text-center font-semibold text-slate-600 shadow-[0_1px_0_0_#cbd5e1]">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {records.map((record, index) => (
                <tr key={record.id} className="hover:bg-emerald-50/40 odd:bg-slate-50/40">
                  <td className="w-12 border-r border-slate-200 bg-slate-100/70 px-2 py-2 text-center font-mono text-[11px] text-slate-400">
                    {index + 1}
                  </td>
                  <td className="whitespace-nowrap border-r border-slate-200 px-3 py-2 font-mono text-slate-700">
                    {formatDate(record.period_date)}
                  </td>
                  {showSeriesColumn && (
                    <td className="whitespace-nowrap border-r border-slate-200 px-3 py-2 text-slate-600">
                      {record.config_id ? labelByConfigId[record.config_id] || '—' : '—'}
                    </td>
                  )}
                  <td className="whitespace-nowrap border-r border-slate-200 px-3 py-2 text-right font-mono font-semibold text-slate-900">
                    {record.value} {unitForRecord(record)}
                  </td>
                  {isImportBased && (
                    <td className="border-r border-slate-200 px-3 py-2">
                      <SourceBadge source={record.source} />
                    </td>
                  )}
                  <td className="border-r border-slate-200 px-3 py-2 text-slate-600">
                    {record.comment || <span className="text-slate-300">—</span>}
                  </td>
                  <td className="whitespace-nowrap border-r border-slate-200 px-3 py-2 text-slate-600">
                    {record.recorded_by_user?.full_name || <span className="text-slate-300">—</span>}
                  </td>
                  {canManage && (
                    <td className="px-3 py-2 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditRecord(record)}
                          aria-label="Modifier"
                          title="Modifier la cellule"
                          className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-primary"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(record)}
                          aria-label="Supprimer"
                          title="Supprimer la ligne"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="border-t border-slate-200 bg-slate-50 px-3 py-2">
        <Pagination page={historyPage} totalPages={history.pagination.total_pages} onPageChange={setHistoryPage} />
      </div>
    </div>
  );
}

// Sélectionne parmi les colonnes détectées d'un import (aperçu du wizard), ou saisie libre
// quand aucun fichier n'est chargé dans ce contexte (édition de la recette hors import) — la
// valeur doit alors correspondre exactement à un en-tête d'un futur fichier importé.
function ColumnField({ label, value, onChange, columns, required, placeholder }) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
      {columns ? (
        <select
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
        >
          <option value="">{placeholder || 'Sélectionner une colonne'}</option>
          {columns.map((col) => (
            <option key={col} value={col}>
              {col}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Nom exact de la colonne"
          className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
        />
      )}
    </div>
  );
}

// Une ou plusieurs conditions (colonne/opérateur/valeur), combinables en ET/OU — utilisées
// pour restreindre les lignes prises en compte par n'importe quel type de calcul (pas
// seulement le pourcentage). columns=null (édition hors import) bascule la colonne en
// saisie libre plutôt qu'un select.
function FilterBuilder({ filters, filterLogic, onChange, columns, sampleRows, required }) {
  function updateFilter(index, patch) {
    onChange({ filters: filters.map((f, i) => (i === index ? { ...f, ...patch } : f)), filter_logic: filterLogic });
  }
  function addFilter() {
    onChange({ filters: [...filters, { column: '', operator: 'equals', value: '' }], filter_logic: filterLogic });
  }
  function removeFilter(index) {
    onChange({ filters: filters.filter((_, i) => i !== index), filter_logic: filterLogic });
  }

  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-700">
        Conditions {required ? '' : '(optionnel)'}
      </label>

      {filters.length === 0 && (
        <p className="mb-2 text-xs text-slate-400">
          {required ? 'Ajoutez au moins une condition.' : 'Sans condition, toutes les lignes de la période sont prises en compte.'}
        </p>
      )}

      <div className="space-y-2">
        {filters.map((filter, index) => {
          const suggestions =
            filter.column && sampleRows
              ? Array.from(
                  new Set(
                    sampleRows
                      .map((row) => row[filter.column])
                      .filter((v) => v !== undefined && v !== null && v !== '')
                      .map(String)
                  )
                )
              : [];
          const needsValue = !OPERATORS_WITHOUT_VALUE.has(filter.operator);

          return (
            <div key={index} className="flex flex-wrap items-center gap-1.5 rounded-md border border-slate-200 p-2">
              {index > 0 && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
                  {filterLogic === 'any' ? 'ou' : 'et'}
                </span>
              )}
              {columns ? (
                <select
                  value={filter.column}
                  onChange={(e) => updateFilter(index, { column: e.target.value })}
                  className={`rounded-md border px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary ${
                    filter.column ? 'border-slate-300' : 'border-amber-300'
                  }`}
                >
                  <option value="">Colonne</option>
                  {columns.map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={filter.column}
                  onChange={(e) => updateFilter(index, { column: e.target.value })}
                  placeholder="Colonne"
                  className={`w-28 rounded-md border px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary ${
                    filter.column ? 'border-slate-300' : 'border-amber-300'
                  }`}
                />
              )}
              <select
                value={filter.operator}
                onChange={(e) => updateFilter(index, { operator: e.target.value })}
                className="rounded-md border border-slate-300 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
              >
                {FILTER_OPERATOR_OPTIONS.map((op) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </select>
              {needsValue && (
                <>
                  <input
                    type="text"
                    list={`kpi-filter-suggestions-${index}`}
                    value={filter.value}
                    onChange={(e) => updateFilter(index, { value: e.target.value })}
                    placeholder="Valeur"
                    className={`min-w-0 flex-1 rounded-md border px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary ${
                      filter.value ? 'border-slate-300' : 'border-amber-300'
                    }`}
                  />
                  {suggestions.length > 0 && (
                    <datalist id={`kpi-filter-suggestions-${index}`}>
                      {suggestions.map((v) => (
                        <option key={v} value={v} />
                      ))}
                    </datalist>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => removeFilter(index)}
                aria-label="Supprimer la condition"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between">
        <button
          type="button"
          onClick={addFilter}
          className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          <Plus size={14} />
          Ajouter une condition
        </button>
        {filters.length > 1 && (
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>Combiner :</span>
            <select
              value={filterLogic}
              onChange={(e) => onChange({ filters, filter_logic: e.target.value })}
              className="rounded-md border border-slate-300 px-1.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            >
              <option value="all">Toutes (ET)</option>
              <option value="any">Au moins une (OU)</option>
            </select>
          </div>
        )}
      </div>
    </div>
  );
}

// Champs dynamiques de la recette de calcul, réutilisés dans le wizard d'import (columns =
// celles détectées à l'étape 1, avec suggestions de valeurs tirées de l'aperçu) et dans
// l'édition seule de la recette (columns = null, saisie libre du nom de colonne).
function CalculationConfigFields({ form, onChange, columns, sampleRows }) {
  return (
    <div className="space-y-4">
      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Nom de la série</label>
        <input
          type="text"
          value={form.label}
          onChange={(e) => onChange({ ...form, label: e.target.value })}
          placeholder="ex : Conforme, Non conforme, Délai moyen..."
          className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
        />
        <p className="mt-1 text-xs text-slate-400">
          Le nom affiché sur le graphique et dans la légende — utile pour comparer plusieurs
          séries sur le même KPI (ex : "Conforme" et "Non conforme" côte à côte).
        </p>
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Type de calcul</label>
        <select
          value={form.calc_type}
          onChange={(e) => onChange({ ...form, calc_type: e.target.value })}
          className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
        >
          {CALC_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {['sum', 'average', 'min', 'max'].includes(form.calc_type) && (
        <ColumnField
          label="Colonne à calculer"
          required
          value={form.source_column}
          onChange={(v) => onChange({ ...form, source_column: v })}
          columns={columns}
        />
      )}

      {form.calc_type === 'count_grouped' && (
        <ColumnField
          label="Colonne de regroupement"
          required
          value={form.group_by_column}
          onChange={(v) => onChange({ ...form, group_by_column: v })}
          columns={columns}
        />
      )}

      <FilterBuilder
        filters={form.filters}
        filterLogic={form.filter_logic}
        onChange={(patch) => onChange({ ...form, ...patch })}
        columns={columns}
        sampleRows={sampleRows}
        required={form.calc_type === 'ratio'}
      />

      <div>
        <ColumnField
          label="Colonne de période (optionnel)"
          value={form.period_column}
          onChange={(v) => onChange({ ...form, period_column: v })}
          columns={columns}
          placeholder="Aucune — préciser la période manuellement"
        />
        <p className="mt-1 text-xs text-slate-400">
          Si le fichier contient une colonne de date/période, sélectionnez-la pour regrouper
          automatiquement le calcul par période. Sinon, laissez vide : la période sera précisée
          manuellement à chaque import.
        </p>
      </div>
    </div>
  );
}

// Rendu partagé entre l'aperçu (dry-run) et le résultat final d'un apply : mêmes champs,
// count_grouped affichant une répartition plutôt qu'une valeur unique.
function ImportResultSummary({ data, unit, seriesLabel }) {
  return (
    <div className="space-y-3">
      {seriesLabel && (
        <div className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary" />
          <span className="text-sm font-semibold text-primary-900">Série importée : {seriesLabel}</span>
        </div>
      )}
      <p className="text-sm text-slate-700">
        <span className="font-medium text-emerald-700">{data.rows_processed}</span> ligne
        {data.rows_processed > 1 ? 's' : ''} traitée{data.rows_processed > 1 ? 's' : ''} sur {data.rows_total}
        {data.rows_rejected > 0 && (
          <>
            {' '}
            · <span className="font-medium text-red-700">{data.rows_rejected}</span> rejetée
            {data.rows_rejected > 1 ? 's' : ''}
          </>
        )}
      </p>

      <div className="space-y-2">
        {data.periods.map((period, index) => (
          <div key={index} className="rounded-md border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-700">{period.period_label}</span>
              {!period.grouped_counts && (
                <span className="text-sm font-semibold text-slate-900">
                  {period.value ?? '—'} {unit || ''}
                </span>
              )}
            </div>

            {period.grouped_counts && (
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {Object.entries(period.grouped_counts).map(([key, count]) => (
                  <li key={key} className="flex items-center justify-between">
                    <span>{key}</span>
                    <span className="font-medium text-slate-800">{count}</span>
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-1 text-xs text-slate-500">
              {period.rows_total} ligne{period.rows_total > 1 ? 's' : ''}
              {period.rows_rejected > 0 ? `, ${period.rows_rejected} rejetée${period.rows_rejected > 1 ? 's' : ''}` : ''}
            </p>

            {!period.persisted && period.skip_reason && (
              <p className="mt-1 text-xs text-amber-600">{period.skip_reason}</p>
            )}

            {period.rejected_details?.length > 0 && (
              <details className="mt-1">
                <summary className="cursor-pointer text-xs font-medium text-red-600">
                  Voir le détail des lignes rejetées
                </summary>
                <ul className="mt-1 space-y-0.5 text-xs text-red-600">
                  {period.rejected_details.map((detail, i) => (
                    <li key={i}>
                      Ligne {detail.row_index} : {detail.reason}
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {period.rows_preview?.length > 0 && (
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-medium text-primary">
                  Voir les lignes prises en compte ({period.rows_preview.filter((row) => row.included).length})
                </summary>
                <div className="mt-2 max-h-56 overflow-auto rounded-md border border-slate-200 bg-white">
                  <table className="min-w-full border-separate border-spacing-0 text-left text-[11px]">
                    <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600 shadow-[0_1px_0_0_#cbd5e1]">
                      <tr>
                        <th className="border-b border-slate-200 px-2.5 py-2 font-semibold">Ligne</th>
                        <th className="border-b border-slate-200 px-2.5 py-2 font-semibold">Série : {seriesLabel || '—'}</th>
                        {Object.keys(period.rows_preview[0].row_data || {}).map((column) => <th key={column} className="border-b border-slate-200 px-2.5 py-2 font-semibold">{column}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {period.rows_preview.slice(0, 100).map((row) => (
                        <tr key={row.row_index} className={row.included ? 'odd:bg-slate-50/70 border-b border-slate-100' : 'bg-red-50 text-slate-400'}>
                          <td className="px-2.5 py-2 font-medium">{row.row_index}</td>
                          <td className="px-2.5 py-2">{row.included ? 'Retenue' : 'Rejetée'}</td>
                          {Object.keys(period.rows_preview[0].row_data || {}).map((column) => <td key={column} className="max-w-40 whitespace-nowrap px-2.5 py-2 text-slate-600">{String(row.row_data?.[column] ?? '—')}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {period.rows_preview.length > 100 && <p className="mt-1 text-[11px] text-slate-400">Aperçu limité aux 100 premières lignes. Le résultat porte sur les {period.rows_preview.length} lignes.</p>}
              </details>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// Assistant d'import générique en 3 étapes : dépôt du fichier, configuration (ou réemploi)
// de la recette de calcul avec aperçu, puis application réelle et résumé.
export function ImportWizardModal({ kpi, canManage, onClose, onImported }) {
  const aiEnabled = useAiModule('kpis');
  const [step, setStep] = useState(1);
  const fileInputRef = useRef(null);

  const [sourceMode, setSourceMode] = useState('new'); // 'new' | 'reuse'
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [importData, setImportData] = useState(null);
  const [recentImports, setRecentImports] = useState(null); // null = pas encore chargé
  const [loadingRecent, setLoadingRecent] = useState(false);

  // Un KPI peut porter plusieurs séries (ex : "Conforme" et "Non conforme" comparées sur le
  // même graphique) : existingSeries liste celles déjà enregistrées, selectedSeriesId indique
  // laquelle le formulaire édite ('new' = en créer une supplémentaire).
  const [existingSeries, setExistingSeries] = useState(undefined); // undefined=chargement
  const [selectedSeriesId, setSelectedSeriesId] = useState('new');
  const [configForm, setConfigForm] = useState(EMPTY_CONFIG_FORM);
  const [manualPeriod, setManualPeriod] = useState('');
  const [configError, setConfigError] = useState('');
  const [configWarning, setConfigWarning] = useState('');
  const [applying, setApplying] = useState(false);
  const [suggested, setSuggested] = useState(false);
  // Mode simple par défaut : quand la détection auto trouve une recette complète pour une
  // nouvelle série, on saute le formulaire de recette (type de calcul, filtres, group-by) et on
  // montre directement un résumé + l'aperçu — le formulaire complet reste à un clic via
  // "Ajuster manuellement" pour les cas où la détection se trompe ou ne suffit pas.
  const [simpleMode, setSimpleMode] = useState(true);

  const [livePreview, setLivePreview] = useState(null);
  const [livePreviewLoading, setLivePreviewLoading] = useState(false);
  const [livePreviewError, setLivePreviewError] = useState('');
  const [aiSuggestion, setAiSuggestion] = useState(null);
  const [aiSuggestionLoading, setAiSuggestionLoading] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiAnalyzedImportKey, setAiAnalyzedImportKey] = useState('');
  const [selectedAiSeriesIndex, setSelectedAiSeriesIndex] = useState(0);
  const [selectedAiSeries, setSelectedAiSeries] = useState([]);

  const [result, setResult] = useState(null);

  useEffect(() => {
    api.get(`/kpis/${kpi.id}/series`).then(({ data }) => {
      setExistingSeries(data);
      setSelectedSeriesId('new');
    });
  }, [kpi.id]);

  function selectSeries(id) {
    setSelectedSeriesId(id);
    setConfigError('');
    if (id === 'new') {
      setConfigForm(EMPTY_CONFIG_FORM);
      setSuggested(false);
      setSimpleMode(true);
    } else {
      const series = existingSeries.find((s) => s.id === id);
      if (series) setConfigForm(configToForm(series));
    }
  }

  // Pré-remplit la recette dès que le fichier est analysé, pour une nouvelle série : la
  // colonne de période est repérée par son nom, et une recette de type ratio/moyenne est
  // proposée si une colonne s'y prête clairement — l'utilisateur garde la main pour tout
  // ajuster, mais part d'un formulaire déjà rempli plutôt que vide.
  useEffect(() => {
    if (!importData || selectedSeriesId !== 'new' || suggested) return;
    const periodColumn = detectPeriodColumn(importData.columns);
    const calcSuggestion = detectCalcSuggestion(importData.columns, importData.sample, periodColumn);
    const guess = { ...(periodColumn ? { period_column: periodColumn } : {}), ...(calcSuggestion || {}) };
    if (Object.keys(guess).length > 0) {
      setSuggested(true);
      setConfigForm((prev) => ({ ...prev, ...guess }));
    }
  }, [importData, selectedSeriesId, suggested]);

  function handleFileChange(selected) {
    if (!selected) return;
    setFile(selected);
    setUploadError('');
    setImportData(null);
    setSuggested(false);
    setSimpleMode(true);
    setAiSuggestion(null);
    setAiAnalyzedImportKey('');
    setSelectedAiSeriesIndex(0);
    setSelectedAiSeries([]);
  }

  function handleDownloadTemplate() {
    // title volontairement null : ceci est un modèle vierge à réimporter tel quel, pas un
    // export de données — voir csvExport.js.
    exportToCsv('modele-import-kpi.csv', null, TEMPLATE_HEADERS, buildTemplateRows());
  }

  function loadRecentImports() {
    if (recentImports !== null || loadingRecent) return;
    setLoadingRecent(true);
    api
      .get('/kpi-imports', { params: { limit: 20 } })
      .then(({ data }) => setRecentImports(data))
      .catch(() => setRecentImports([]))
      .finally(() => setLoadingRecent(false));
  }

  async function handleSelectExistingImport(importId) {
    setUploadError('');
    setUploading(true);
    try {
      const { data } = await api.get(`/kpi-imports/${importId}`);
      setImportData(data);
      setAiSuggestion(null);
      setAiAnalyzedImportKey('');
      setSelectedAiSeriesIndex(0);
      setSuggested(false);
      setSimpleMode(true);
      setAiSuggestion(null);
      setAiAnalyzedImportKey('');
      setSelectedAiSeriesIndex(0);
    } catch (err) {
      setUploadError(err.response?.data?.error || "Impossible de charger cet import.");
    } finally {
      setUploading(false);
    }
  }

  async function uploadFile(sheetName) {
    setUploadError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('kpi_id', kpi.id);
      if (sheetName) formData.append('sheet_name', sheetName);
      const { data } = await api.post('/kpi-imports', formData);
      setImportData(data);
    } catch (err) {
      setUploadError(err.response?.data?.error || "Impossible d'importer ce fichier.");
    } finally {
      setUploading(false);
    }
  }

  function handleSheetChange(sheetName) {
    if (!importData || sheetName === importData.sheet_used) return;
    uploadFile(sheetName);
  }

  function configPayload() {
    return {
      label: configForm.label,
      calc_type: configForm.calc_type,
      source_column: configForm.source_column || null,
      filters: configForm.filters,
      filter_logic: configForm.filter_logic,
      group_by_column: configForm.group_by_column || null,
      period_column: configForm.period_column || null,
    };
  }

  const periodReady = Boolean(configForm.period_column || manualPeriod);
  const configComplete = isConfigComplete(configForm);
  const canProceed = configComplete && periodReady;
  // Éligible au mode simple seulement pour une nouvelle série dont la détection auto a produit
  // une recette déjà complète (configComplete, pas canProceed : la période peut encore manquer
  // et se saisir manuellement sans repasser par le formulaire de recette) — sinon (série
  // existante, détection ratée ou incomplète) le formulaire complet reste le seul chemin.
  const showSimpleMode = simpleMode && selectedSeriesId === 'new' && suggested && configComplete;
  const blockingIssues = [
    ...configIssues(configForm),
    ...(periodReady ? [] : ['la période est requise (colonne détectée ou date saisie manuellement)']),
  ];

  async function requestAiSuggestion() {
    setAiSuggestionLoading(true);
    setConfigError('');
    try {
      const { data } = await generateAi(`/kpi-imports/${importData.import.id}/ai-suggestion`, { prompt: aiPrompt }, Boolean(aiSuggestion));
      setAiSuggestion(data);
    } catch (err) {
      setConfigError(err.response?.data?.error || 'Impossible de proposer une recette IA.');
    } finally {
      setAiSuggestionLoading(false);
    }
  }

  useSavedAiResult(aiEnabled && importData?.import?.id ? `/kpi-imports/${importData.import.id}/ai-suggestion` : null,
    {}, setAiSuggestion, setConfigError);

  function applyAiSuggestion() {
    if (!aiSuggestion) return;
    const suggestion = aiSuggestion.series?.[selectedAiSeriesIndex] || aiSuggestion;
    setConfigForm((prev) => ({
      ...prev,
      label: suggestion.label || prev.label,
      calc_type: suggestion.calc_type || prev.calc_type,
      source_column: suggestion.source_column || '',
      period_column: suggestion.period_column || '',
      group_by_column: suggestion.group_by_column || '',
      filters: Array.isArray(suggestion.filters) ? suggestion.filters : [],
      filter_logic: suggestion.filter_logic || 'all',
    }));
    setSuggested(true);
    setSimpleMode(false);
  }

  function toggleAiSeries(index) {
    setSelectedAiSeries((current) => (current.includes(index) ? current.filter((item) => item !== index) : [...current, index]));
  }

  // Aperçu live : recalcule à chaque changement de champ via /evaluate, qui n'enregistre
  // rien (ni la recette, ni de valeur) — contrairement à l'ancienne version qui exigeait de
  // sauvegarder la recette avant de pouvoir cliquer "Aperçu". Débounce léger pour ne pas
  // spammer l'API à chaque frappe dans le champ "Valeur".
  useEffect(() => {
    if (step !== 2 || !importData || !canProceed) {
      setLivePreview(null);
      setLivePreviewError('');
      return undefined;
    }

    const timer = setTimeout(() => {
      setLivePreviewLoading(true);
      setLivePreviewError('');
      const body = { ...configPayload() };
      if (!configForm.period_column) {
        body.period_date = manualPeriod ? `${manualPeriod}-01` : undefined;
      }
      api
        .post(`/kpi-imports/${importData.import.id}/evaluate`, body)
        .then(({ data }) => setLivePreview(data))
        .catch((err) => {
          setLivePreview(null);
          setLivePreviewError(err.response?.data?.error || "Impossible de calculer l'aperçu.");
        })
        .finally(() => setLivePreviewLoading(false));
    }, 450);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, importData, configForm, manualPeriod, canProceed]);

  async function handleValidate() {
    setConfigError('');
    setApplying(true);
    try {
      const suggestedSeries = aiSuggestion?.series || [];
      const selectedSeriesToCreate = selectedAiSeries.length > 1 ? selectedAiSeries.map((index) => suggestedSeries[index]).filter(Boolean) : [];
      if (selectedSeriesToCreate.length > 1 && selectedSeriesId === 'new') {
        const results = [];
        for (const series of selectedSeriesToCreate) {
          const { data: savedConfig } = await api.post(`/kpis/${kpi.id}/series`, {
            label: series.label,
            calc_type: series.calc_type,
            source_column: series.source_column || null,
            filters: series.filters || [],
            filter_logic: series.filter_logic || 'all',
            group_by_column: series.group_by_column || null,
            period_column: series.period_column || null,
          });
          const body = { dry_run: false, config_id: savedConfig.id };
          if (!series.period_column) body.period_date = manualPeriod ? `${manualPeriod}-01` : undefined;
          results.push(await api.post(`/kpi-imports/${importData.import.id}/apply`, body));
        }
        setResult(results[results.length - 1].data);
        onImported();
        setStep(3);
        return;
      }
      const isNewSeries = selectedSeriesId === 'new';
      const { data: savedConfig } = isNewSeries
        ? await api.post(`/kpis/${kpi.id}/series`, configPayload())
        : await api.patch(`/kpis/${kpi.id}/series/${selectedSeriesId}`, configPayload());
      setConfigWarning(savedConfig.warning || '');
      const body = { dry_run: false, config_id: savedConfig.id };
      if (!configForm.period_column) {
        body.period_date = manualPeriod ? `${manualPeriod}-01` : undefined;
      }
      const { data } = await api.post(`/kpi-imports/${importData.import.id}/apply`, body);
      setResult(data);
      onImported();
      setStep(3);
    } catch (err) {
      setConfigError(err.response?.data?.error || "Impossible d'appliquer le calcul.");
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="max-h-[90vh] w-full overflow-y-auto overflow-x-hidden rounded-t-xl bg-white p-5 sm:max-w-2xl sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Importer un fichier</h2>
            <p className="text-sm text-slate-500">{kpi.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        <div className="mb-5 flex items-center text-xs font-medium text-slate-400">
          {['Fichier', 'Calcul', 'Résultat'].map((label, index) => {
            const stepNumber = index + 1;
            const active = step === stepNumber;
            const done = step > stepNumber;
            return (
              <div key={label} className="flex items-center">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] ${
                    active ? 'bg-primary text-white' : done ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  {done ? <Check size={12} /> : stepNumber}
                </span>
                <span className={`mx-1.5 ${active ? 'text-slate-700' : ''}`}>{label}</span>
                {stepNumber < 3 && <span className="mr-1.5 h-px w-4 bg-slate-200" />}
              </div>
            );
          })}
        </div>

        {step === 1 && (
          <div>
            <div className="mb-3 flex gap-4 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setSourceMode('new')}
                className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${
                  sourceMode === 'new' ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                Nouveau fichier
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceMode('reuse');
                  loadRecentImports();
                }}
                className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${
                  sourceMode === 'reuse' ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                Réutiliser un import
              </button>
            </div>

            {uploadError && (
              <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{uploadError}</p>
            )}

            {sourceMode === 'new' && (
              <>
                <div className="mb-3 flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-xs text-slate-500">
                    Pas encore de fichier prêt ? Téléchargez un modèle et adaptez-le : gardez seulement les colonnes
                    utiles à votre calcul.
                  </p>
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                  >
                    <Download size={14} />
                    Modèle
                  </button>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    handleFileChange(e.dataTransfer.files?.[0] ?? null);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex cursor-pointer flex-col items-center gap-2 rounded-md border-2 border-dashed px-4 py-8 text-center transition-colors ${
                    dragActive ? 'border-primary bg-primary-50' : 'border-slate-300 hover:border-slate-400'
                  }`}
                >
                  <Upload size={24} className="text-slate-400" />
                  {file ? (
                    <p className="text-sm font-medium text-slate-700">{file.name}</p>
                  ) : (
                    <p className="text-sm text-slate-500">Glissez-déposez un fichier CSV ou Excel ici, ou cliquez pour parcourir</p>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                    onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </div>

                <AiModuleGate module="kpis">
                <div className="mt-4 rounded-md border border-blue-200 bg-blue-50 p-3">
                  <label className="block text-sm font-medium text-blue-900">Consigne pour l’analyse IA</label>
                  <p className="mt-1 text-xs text-blue-700">Écris ce que tu veux mesurer. L’analyse démarrera automatiquement après le dépôt du fichier original.</p>
                  <textarea
                    value={aiPrompt}
                    onChange={(event) => setAiPrompt(event.target.value)}
                    rows={3}
                    placeholder="Ex : calcule le taux de conformité par mois, utilise Résultat, considère Conforme comme positif et ignore les lignes vides."
                    className="mt-2 w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-sm text-slate-700 placeholder:text-slate-500 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                </AiModuleGate>

                {file && !importData && (
                  <button
                    type="button"
                    onClick={() => uploadFile()}
                    disabled={uploading}
                    className="mt-4 w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
                  >
                    {uploading ? 'Analyse en cours...' : 'Analyser le fichier'}
                  </button>
                )}

                {importData?.available_sheets?.length > 1 && (
                  <div className="mt-4">
                    <label className="mb-1 block text-sm font-medium text-slate-700">Onglet à utiliser</label>
                    <select
                      value={importData.sheet_used}
                      onChange={(e) => handleSheetChange(e.target.value)}
                      disabled={uploading}
                      className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                    >
                      {importData.available_sheets.map((sheet) => (
                        <option key={sheet} value={sheet}>
                          {sheet}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            {sourceMode === 'reuse' && (
              <div>
                {loadingRecent && (
                  <div className="space-y-2">
                    {[0, 1, 2].map((key) => (
                      <div key={key} className="h-16 animate-pulse rounded-md bg-slate-100" />
                    ))}
                  </div>
                )}

                {!loadingRecent && recentImports?.length === 0 && (
                  <p className="py-6 text-center text-sm text-slate-400">Aucun import récent dans votre organisation.</p>
                )}

                {!loadingRecent && recentImports?.length > 0 && (
                  <div className="max-h-72 space-y-2 overflow-y-auto overflow-x-hidden">
                    {recentImports.map((imp) => (
                      <button
                        key={imp.id}
                        type="button"
                        onClick={() => handleSelectExistingImport(imp.id)}
                        disabled={uploading}
                        className={`block w-full rounded-md border p-3 text-left hover:bg-slate-50 disabled:opacity-60 ${
                          importData?.import?.id === imp.id ? 'border-primary bg-primary-50' : 'border-slate-200'
                        }`}
                      >
                        <p className="text-sm font-medium text-slate-800">{imp.file_name || 'Fichier sans nom'}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatDate(imp.imported_at)} · {imp.row_count} ligne{imp.row_count > 1 ? 's' : ''}
                          {imp.kpi?.name ? ` · déposé pour "${imp.kpi.name}"` : ''}
                        </p>
                        <p className="mt-1 truncate text-xs text-slate-400">{(imp.detected_columns || []).join(', ')}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {importData && (
              <div className="mt-4">
                    {importData.quality_report && (
                      <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        <p className="font-semibold">Contrôle automatique du fichier</p>
                        <div className="mt-1 grid gap-1 sm:grid-cols-2">
                          <span>{importData.quality_report.total_rows} lignes originales</span>
                          <span>{importData.quality_report.empty_rows} ligne(s) vide(s)</span>
                          <span>{importData.quality_report.empty_columns.length} colonne(s) vide(s)</span>
                          <span>{importData.quality_report.duplicate_count} doublon(s) détecté(s)</span>
                        </div>
                        {importData.quality_report.status_column && <p className="mt-1">Colonne de statut détectée : <strong>{importData.quality_report.status_column}</strong></p>}
                        {importData.quality_report.statuses.length > 0 && <p className="mt-1">Valeurs détectées : {importData.quality_report.statuses.join(', ')}</p>}
                        {importData.quality_report.duplicate_count > 0 && <p className="mt-1 font-medium">Vérifie les doublons avant de choisir le calcul.</p>}
                      </div>
                    )}
                <p className="text-sm font-medium text-slate-700">
                  {importData.row_count} ligne{importData.row_count > 1 ? 's' : ''} détectée
                  {importData.row_count > 1 ? 's' : ''}, {importData.columns.length} colonne
                  {importData.columns.length > 1 ? 's' : ''}
                </p>
                <div className="mt-2 max-h-56 overflow-auto rounded-md border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-slate-500">
                      <tr>
                        {importData.columns.map((col) => (
                          <th key={col} className="whitespace-nowrap px-2 py-1.5 font-medium">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importData.sample.map((row, index) => (
                        <tr key={index}>
                          {importData.columns.map((col) => (
                            <td key={col} className="whitespace-nowrap px-2 py-1.5 text-slate-600">
                              {row[col] === null || row[col] === undefined || row[col] === '' ? '—' : String(row[col])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700"
                >
                  Continuer
                  <ArrowRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div>
            {existingSeries === undefined ? (
              <div className="space-y-2">
                {[0, 1].map((key) => (
                  <div key={key} className="h-8 animate-pulse rounded-md bg-slate-100" />
                ))}
              </div>
            ) : (
              <>
                {/* Le choix de réutiliser/modifier une série existante passe par un PATCH,
                    réservé à admin/manager (voir kpis.js) — un member ne voit que la
                    création d'une nouvelle série, toujours autorisée. */}
                {canManage && existingSeries.length > 0 && (
                  <div className="mb-4">
                    <p className="mb-2 text-sm font-medium text-slate-700">Série à calculer</p>
                    <div className="space-y-2">
                      {existingSeries.map((series) => (
                        <button
                          key={series.id}
                          type="button"
                          onClick={() => selectSeries(series.id)}
                          className={`block w-full rounded-md border p-3 text-left ${
                            selectedSeriesId === series.id ? 'border-primary bg-primary-50' : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <p className="text-sm font-medium text-slate-800">{series.label}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {CALC_TYPE_LABELS[series.calc_type]}
                            {describeFiltersShort(series.filters, series.filter_logic)
                              ? ` — ${describeFiltersShort(series.filters, series.filter_logic)}`
                              : ''}
                          </p>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => selectSeries('new')}
                        className={`flex w-full items-center gap-1.5 rounded-md border border-dashed p-3 text-left text-sm font-medium ${
                          selectedSeriesId === 'new' ? 'border-primary bg-primary-50 text-primary' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Plus size={14} />
                        Nouvelle série
                      </button>
                    </div>
                  </div>
                )}

                {suggested && selectedSeriesId === 'new' && !showSimpleMode && (
                  <p className="mb-3 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
                    Configuration pré-remplie automatiquement d'après votre fichier — vérifiez et ajustez si besoin.
                  </p>
                )}

                {showSimpleMode ? (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                    <p className="text-sm font-medium text-slate-800">{configForm.label}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {CALC_TYPE_LABELS[configForm.calc_type]}
                      {describeFiltersShort(configForm.filters, configForm.filter_logic)
                        ? ` — ${describeFiltersShort(configForm.filters, configForm.filter_logic)}`
                        : ''}
                      {configForm.period_column ? ` · période : colonne "${configForm.period_column}"` : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSimpleMode(false)}
                      className="mt-2 text-xs font-medium text-primary hover:underline"
                    >
                      Ajuster manuellement
                    </button>
                  </div>
                ) : (
                  <CalculationConfigFields
                    form={configForm}
                    onChange={setConfigForm}
                    columns={importData.columns}
                    sampleRows={importData.sample}
                  />
                )}

                <AiModuleGate module="kpis">
                <div className="mt-4 rounded-md border border-blue-200 bg-blue-50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><p className="text-sm font-medium text-blue-900">Deuxième import : analyse IA du fichier original</p><p className="text-xs text-blue-700">Décris ce que tu veux mesurer avant l’analyse. L’IA transforme le fichier en proposition de données KPI, sans appliquer ni créer d’action automatiquement.</p></div>
                    <button type="button" onClick={requestAiSuggestion} disabled={aiSuggestionLoading} className="rounded-md border border-blue-300 bg-white px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-60">{aiSuggestionLoading ? 'Analyse des séries…' : aiSuggestion ? 'Régénérer les séries avec l’IA' : 'Proposer les séries avec l’IA'}</button>
                  </div>
                  <textarea value={aiPrompt} onChange={(event) => setAiPrompt(event.target.value)} placeholder="Ex : calcule le taux de conformité par mois en utilisant la colonne Résultat, considère Conforme comme positif et ignore les lignes vides." rows={3} className="mt-3 w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-700 placeholder:text-slate-500 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20" />
                  {aiSuggestion && <div className="mt-2 rounded border border-blue-200 bg-white p-2 text-xs text-slate-700">
                    <p><strong>Propositions adaptées :</strong> {aiSuggestion.explanation}</p>
                    {(aiSuggestion.series || [aiSuggestion]).map((series, index) => (
                      <label key={`${series.label || 'serie'}-${index}`} className={`mt-2 flex cursor-pointer items-start gap-2 rounded border p-2 ${selectedAiSeries.includes(index) || selectedAiSeriesIndex === index ? 'border-primary bg-primary/5' : 'border-slate-200'}`}>
                        <input type="checkbox" checked={selectedAiSeries.includes(index)} onChange={() => { toggleAiSeries(index); setSelectedAiSeriesIndex(index); }} className="mt-0.5" />
                        <span><strong>{series.label}</strong> · {CALC_TYPE_LABELS[series.calc_type] || series.calc_type} · confiance {series.confidence ?? aiSuggestion.confidence ?? 0} %<span className="block text-slate-500">{series.explanation}</span></span>
                      </label>
                    ))}
                    {aiSuggestion.warnings?.length > 0 && <p className="mt-2 text-amber-700">Attention : {aiSuggestion.warnings.join(' · ')}</p>}
                    <p className="mt-1 text-slate-500">{aiSuggestion.analyzed_rows || 0} ligne(s) analysée(s) depuis le fichier original.</p>
                    <button type="button" onClick={applyAiSuggestion} className="mt-2 font-medium text-primary underline underline-offset-2">Appliquer la proposition sélectionnée pour la vérifier</button>
                    {selectedAiSeries.length > 1 && <p className="mt-2 font-medium text-primary">{selectedAiSeries.length} séries seront créées sur le même graphique.</p>}
                  </div>}
                </div>
                </AiModuleGate>

                {!configForm.period_column && (
                  <div className="mt-4">
                    <label className="mb-1 block text-sm font-medium text-slate-700">Période de cet import</label>
                    <input
                      type="month"
                      value={manualPeriod}
                      onChange={(e) => setManualPeriod(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                    />
                    <p className="mt-1 text-xs text-slate-400">
                      Aucune colonne de période sélectionnée : toutes les lignes de ce fichier seront rattachées à cette
                      période unique.
                    </p>
                  </div>
                )}

                {configError && (
                  <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{configError}</p>
                )}
                {configWarning && (
                  <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
                    {configWarning}
                  </p>
                )}

                {livePreviewError && (
                  <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
                    {livePreviewError}
                  </p>
                )}

                {canProceed && (livePreviewLoading || livePreview) && (
                  <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3">
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      Aperçu {livePreviewLoading && '— calcul en cours...'}
                    </p>
                    {livePreview && <ImportResultSummary data={livePreview} unit={kpi.unit} seriesLabel={configForm.label} />}
                  </div>
                )}

                {!canProceed && blockingIssues.length > 0 && (
                  <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                    Pour valider, corrigez : {blockingIssues.join(' · ')}.
                  </p>
                )}

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft size={16} />
                    Retour
                  </button>
                  <button
                    type="button"
                    onClick={handleValidate}
                    disabled={applying || !canProceed}
                    className="flex-1 rounded-md bg-primary py-2.5 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
                  >
                    {applying ? 'Validation...' : "Valider l'import"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {step === 3 && result && (
          <div>
            <p className="mb-4 flex items-center gap-2 text-sm font-medium text-emerald-700">
              <CheckCircle2 size={16} />
              Import appliqué avec succès
            </p>
            <ImportResultSummary data={result} unit={kpi.unit} seriesLabel={configForm.label} />
            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700"
            >
              Fermer
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Gestion des séries de calcul d'un KPI, hors import — accessible depuis les paramètres du
// KPI pour créer/modifier/supprimer des séries sans devoir redéposer un fichier. Un KPI peut
// porter plusieurs séries (ex : "Conforme" et "Non conforme"), chacune avec sa propre recette,
// affichées ensemble sur le même graphique.
export function SeriesManagerModal({ kpi, canManage, onClose, onSaved }) {
  const [loading, setLoading] = useState(true);
  const [series, setSeries] = useState([]);
  const [editingId, setEditingId] = useState(null); // null = liste, 'new' = création, sinon id édité
  const [form, setForm] = useState(EMPTY_CONFIG_FORM);
  const [settingsForm, setSettingsForm] = useState(EMPTY_SERIES_SETTINGS_FORM);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  function loadSeries() {
    setLoading(true);
    api
      .get(`/kpis/${kpi.id}/series`)
      .then(({ data }) => setSeries(data))
      .catch(() => setError('Impossible de charger les séries.'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadSeries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kpi.id]);

  function startCreate() {
    setEditingId('new');
    setForm(EMPTY_CONFIG_FORM);
    setSettingsForm(EMPTY_SERIES_SETTINGS_FORM);
    setError('');
    setWarning('');
  }

  function startEdit(s) {
    setEditingId(s.id);
    setForm(configToForm(s));
    setSettingsForm(seriesSettingsToForm(s));
    setError('');
    setWarning('');
  }

  // Choix « global / propre » : seulement à partir de deux séries (voir ManualSeriesManagerModal).
  const seriesCountAfterSave = editingId === 'new' ? series.length + 1 : series.length;
  const showSettings = seriesCountAfterSave >= 2;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setWarning('');

    const settingsError = showSettings ? validateSeriesSettingsForm(settingsForm) : '';
    if (settingsError) {
      setError(settingsError);
      return;
    }

    setSubmitting(true);

    const payload = {
      label: form.label,
      calc_type: form.calc_type,
      source_column: form.source_column || null,
      filters: form.filters,
      filter_logic: form.filter_logic,
      group_by_column: form.group_by_column || null,
      period_column: form.period_column || null,
      ...(showSettings ? seriesSettingsPayload(settingsForm) : {}),
    };

    // onSaved() volontairement hors du try : voir KpiFormModal pour l'incident de référence —
    // un bug du handler parent ne doit jamais se faire passer pour un échec de l'appel API.
    let data;
    try {
      ({ data } =
        editingId === 'new'
          ? await api.post(`/kpis/${kpi.id}/series`, payload)
          : await api.patch(`/kpis/${kpi.id}/series/${editingId}`, payload));
    } catch (err) {
      setError(err.response?.data?.error || "Impossible d'enregistrer la série.");
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    onSaved();
    loadSeries();
    if (data.warning) {
      setWarning(data.warning);
    } else {
      setEditingId(null);
    }
  }

  async function handleDelete(s) {
    if (!window.confirm(`Supprimer la série "${s.label}" ? Les valeurs qu'elle a calculées seront supprimées avec elle.`)) {
      return;
    }
    setError('');
    setDeletingId(s.id);

    // onSaved() volontairement hors du try : voir KpiFormModal pour l'incident de référence.
    try {
      await api.delete(`/kpis/${kpi.id}/series/${s.id}`);
    } catch {
      setError('Impossible de supprimer cette série.');
      setDeletingId(null);
      return;
    }
    setDeletingId(null);
    onSaved();
    loadSeries();
  }

  const isFormView = editingId !== null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="max-h-[90vh] w-full overflow-y-auto overflow-x-hidden rounded-t-xl bg-white p-5 sm:max-w-md sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {isFormView ? (editingId === 'new' ? 'Nouvelle série' : 'Modifier la série') : 'Séries de calcul'}
            </h2>
            <p className="text-sm text-slate-500">{kpi.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {loading ? (
          <div className="space-y-2">
            {[0, 1].map((key) => (
              <div key={key} className="h-14 animate-pulse rounded-md bg-slate-100" />
            ))}
          </div>
        ) : isFormView ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="text-xs font-medium text-primary hover:underline"
            >
              ← Retour à la liste
            </button>

            <CalculationConfigFields form={form} onChange={setForm} columns={null} sampleRows={null} />

            {showSettings && <SeriesSettingsFields kpi={kpi} value={settingsForm} onChange={setSettingsForm} />}

            {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
            {warning && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">{warning}</p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
            >
              {submitting ? 'Enregistrement...' : 'Enregistrer la série'}
            </button>
          </form>
        ) : (
          <div>
            {series.length === 0 ? (
              <p className="mb-4 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Aucune série enregistrée pour l'instant.
              </p>
            ) : (
              <div className="mb-4 space-y-2">
                {series.map((s) => (
                  <div key={s.id} className="rounded-md border border-slate-200 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-medium text-slate-800">{s.label}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {CALC_TYPE_LABELS[s.calc_type]}
                          {describeFiltersShort(s.filters, s.filter_logic)
                            ? ` — ${describeFiltersShort(s.filters, s.filter_logic)}`
                            : ''}
                        </p>
                        {series.length >= 2 && <p className="mt-0.5 break-words text-xs text-slate-500">{seriesSettingsSummary(kpi, s)}</p>}
                      </div>
                      {canManage && (
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(s)}
                            aria-label="Modifier"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-primary"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(s)}
                            disabled={deletingId === s.id}
                            aria-label="Supprimer"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-600 disabled:opacity-60"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {error && <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

            <button
              type="button"
              onClick={startCreate}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              <Plus size={16} />
              Nouvelle série
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Paramétrage d'une série (courbe) : unité, objectif cible et sens de l'objectif. À partir de
// deux séries, chacune doit être soit « globale » (elle reprend ceux du KPI), soit « propre » (ses
// trois valeurs, requises ensemble) — le mode global est présélectionné, jamais un état vide.
// value/onChange : voir lib/kpiSeriesSettings.js (EMPTY_SERIES_SETTINGS_FORM).
function SeriesSettingsFields({ kpi, value, onChange }) {
  const globalSettings = resolveSeriesSettings(kpi, null);
  const globalTarget = formatTarget(globalSettings);
  const update = (patch) => onChange({ ...value, ...patch });
  const inputClass =
    'w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary';

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium text-slate-700">Unité et objectif de cette série</legend>

      <label
        className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-3 ${
          value.mode === 'global' ? 'border-primary bg-primary-50' : 'border-slate-200 hover:bg-slate-50'
        }`}
      >
        <input
          type="radio"
          name="series-settings-mode"
          checked={value.mode === 'global'}
          onChange={() => update({ mode: 'global' })}
          className="mt-0.5 h-4 w-4 shrink-0 text-primary focus:ring-primary"
        />
        <span className="min-w-0 text-sm">
          <span className="block font-medium text-slate-800">Comme le KPI (global)</span>
          <span className="block break-words text-xs text-slate-500">
            Unité : {globalSettings.unit || 'non définie'} · Objectif : {globalTarget || 'non défini'}
          </span>
        </span>
      </label>

      <label
        className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-3 ${
          value.mode === 'custom' ? 'border-primary bg-primary-50' : 'border-slate-200 hover:bg-slate-50'
        }`}
      >
        <input
          type="radio"
          name="series-settings-mode"
          checked={value.mode === 'custom'}
          onChange={() => update({ mode: 'custom' })}
          className="mt-0.5 h-4 w-4 shrink-0 text-primary focus:ring-primary"
        />
        <span className="min-w-0 text-sm">
          <span className="block font-medium text-slate-800">Propre à cette série</span>
          <span className="block text-xs text-slate-500">
            Utile quand elle ne se mesure pas comme les autres (ex : un délai en heures à côté d'un taux en %).
          </span>
        </span>
      </label>

      {value.mode === 'custom' && (
        <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Unité de mesure</label>
            <input
              type="text"
              list="kpi-series-unit-suggestions"
              required
              placeholder="jours, %, heures..."
              value={value.unit}
              onChange={(e) => update({ unit: e.target.value })}
              className={inputClass}
            />
            <datalist id="kpi-series-unit-suggestions">
              {COMMON_KPI_UNITS.map((unit) => (
                <option key={unit} value={unit} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Objectif cible</label>
            <input
              type="number"
              step="any"
              required
              inputMode="decimal"
              value={value.target}
              onChange={(e) => update({ target: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Sens de l'objectif</label>
            <select value={value.direction} onChange={(e) => update({ direction: e.target.value })} className={inputClass}>
              <option value="min">Plus haut, mieux c'est (≥)</option>
              <option value="max">Plus bas, mieux c'est (≤)</option>
            </select>
            <p className="mt-1 text-xs text-slate-400">
              {value.direction === 'max' ? 'Ex : taux de retour, délai.' : 'Ex : taux de service, taux de conformité.'}
            </p>
          </div>
        </div>
      )}
    </fieldset>
  );
}

// Résumé d'une série dans la liste des modales de séries : « Unité et objectif du KPI » ou les
// siens (« heures · ≤ 24 heures »).
function seriesSettingsSummary(kpi, config) {
  const settings = resolveSeriesSettings(kpi, config);
  if (!settings.custom) return 'Comme le KPI';
  return [settings.unit, formatTarget(settings)].filter(Boolean).join(' · ');
}

// Calqué sur SeriesManagerModal (séries de calcul, KPI import) mais bien plus simple : une
// série manuelle n'est qu'un label (calc_type fixé à 'manual' côté serveur), pas de recette de
// calcul à construire — voir POST /kpis/:id/series et RecordModal, qui liste ces séries dans
// son sélecteur dès qu'il y en a au moins une.
export function ManualSeriesManagerModal({ kpi, canManage, onClose, onSaved }) {
  const [loading, setLoading] = useState(true);
  const [series, setSeries] = useState([]);
  const [editingId, setEditingId] = useState(null); // null = liste, 'new' = création, sinon id édité
  const [label, setLabel] = useState('');
  const [settingsForm, setSettingsForm] = useState(EMPTY_SERIES_SETTINGS_FORM);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  function loadSeries() {
    setLoading(true);
    api
      .get(`/kpis/${kpi.id}/series`)
      .then(({ data }) => setSeries(data.filter((s) => s.calc_type === 'manual')))
      .catch(() => setError('Impossible de charger les séries.'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadSeries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kpi.id]);

  function startCreate() {
    setEditingId('new');
    setLabel('');
    setSettingsForm(EMPTY_SERIES_SETTINGS_FORM);
    setError('');
  }

  function startEdit(s) {
    setEditingId(s.id);
    setLabel(s.label);
    setSettingsForm(seriesSettingsToForm(s));
    setError('');
  }

  // Le choix « global / propre » n'a de sens qu'avec au moins deux séries : en créer une quand
  // il y en a déjà une, ou en modifier une parmi plusieurs. Avec une seule série, l'unité et
  // l'objectif du KPI suffisent (et sont ceux affichés).
  const seriesCountAfterSave = editingId === 'new' ? series.length + 1 : series.length;
  const showSettings = seriesCountAfterSave >= 2;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const settingsError = showSettings ? validateSeriesSettingsForm(settingsForm) : '';
    if (settingsError) {
      setError(settingsError);
      return;
    }

    setSubmitting(true);
    const payload = { label, calc_type: 'manual', ...(showSettings ? seriesSettingsPayload(settingsForm) : {}) };
    try {
      if (editingId === 'new') {
        await api.post(`/kpis/${kpi.id}/series`, payload);
      } else {
        await api.patch(`/kpis/${kpi.id}/series/${editingId}`, payload);
      }
    } catch (err) {
      setError(err.response?.data?.error || "Impossible d'enregistrer cette série.");
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    setEditingId(null);
    onSaved();
    loadSeries();
  }

  async function handleDelete(s) {
    if (!window.confirm(`Supprimer la série "${s.label}" ? Les valeurs saisies sous cette courbe seront supprimées avec elle.`)) {
      return;
    }
    setError('');
    setDeletingId(s.id);

    try {
      await api.delete(`/kpis/${kpi.id}/series/${s.id}`);
    } catch {
      setError('Impossible de supprimer cette série.');
      setDeletingId(null);
      return;
    }
    setDeletingId(null);
    onSaved();
    loadSeries();
  }

  const isFormView = editingId !== null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="max-h-[90vh] w-full overflow-y-auto overflow-x-hidden rounded-t-xl bg-white p-5 sm:max-w-md sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {isFormView ? (editingId === 'new' ? 'Nouvelle série' : 'Modifier la série') : 'Séries (courbes)'}
            </h2>
            <p className="text-sm text-slate-500">{kpi.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {loading ? (
          <div className="space-y-2">
            {[0, 1].map((key) => (
              <div key={key} className="h-14 animate-pulse rounded-md bg-slate-100" />
            ))}
          </div>
        ) : isFormView ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <button type="button" onClick={() => setEditingId(null)} className="text-xs font-medium text-primary hover:underline">
              ← Retour à la liste
            </button>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Nom de la série</label>
              <input
                type="text"
                required
                autoFocus
                placeholder="Ex : Ligne A"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
              />
            </div>

            {showSettings ? (
              <SeriesSettingsFields kpi={kpi} value={settingsForm} onChange={setSettingsForm} />
            ) : (
              <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Avec une seule série, l'unité et l'objectif du KPI s'appliquent. Dès la deuxième série, vous choisirez pour chacune
                de garder ceux du KPI ou de définir les siens.
              </p>
            )}

            {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
            >
              {submitting ? 'Enregistrement...' : 'Enregistrer la série'}
            </button>
          </form>
        ) : (
          <div>
            {series.length === 0 ? (
              <p className="mb-4 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Aucune série pour l'instant — chaque valeur saisie forme une seule courbe. Ajoutez-en plusieurs pour comparer
                différentes courbes sur le même graphique (ex : "Ligne A", "Ligne B").
              </p>
            ) : (
              <div className="mb-4 space-y-2">
                {series.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 rounded-md border border-slate-200 p-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium text-slate-800">{s.label}</p>
                      {series.length >= 2 && <p className="mt-0.5 break-words text-xs text-slate-500">{seriesSettingsSummary(kpi, s)}</p>}
                    </div>
                    {canManage && (
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(s)}
                          aria-label="Modifier"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-primary"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s)}
                          disabled={deletingId === s.id}
                          aria-label="Supprimer"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-600 disabled:opacity-60"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {error && <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

            <button
              type="button"
              onClick={startCreate}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              <Plus size={16} />
              Nouvelle série
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ImportsHistoryTable({ imports, kpi }) {
  if (imports === null) {
    return (
      <div className="space-y-2">
        {[0, 1].map((key) => (
          <div key={key} className="h-8 animate-pulse rounded-md bg-slate-100" />
        ))}
      </div>
    );
  }

  if (imports.length === 0) {
    return <p className="py-3 text-sm text-slate-400">Aucun import pour l'instant.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="py-2 pr-3">Date</th>
            <th className="py-2 pr-3">Fichier</th>
            <th className="py-2 pr-3">Importé par</th>
            <th className="py-2 pr-3">Lignes</th>
            <th className="py-2 pr-3">Périodes affectées</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {imports.map((imp) => (
            <tr key={imp.id}>
              <td className="py-2 pr-3 whitespace-nowrap text-slate-700">{formatDate(imp.imported_at)}</td>
              <td className="py-2 pr-3 text-slate-600">{imp.file_name || '—'}</td>
              <td className="py-2 pr-3 whitespace-nowrap text-slate-600">{imp.imported_by_user?.full_name || '—'}</td>
              <td className="py-2 pr-3 whitespace-nowrap text-slate-600">{imp.row_count}</td>
              <td className="py-2 pr-3 text-slate-600">
                {imp.affected_periods.length > 0
                  ? imp.affected_periods.map((p) => formatPeriodShort(p, kpi.frequency)).join(', ')
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Vue dédiée aux KPI 'count_grouped' : pas de point de tendance (jamais persisté dans
// kpi_records, cf. backend), donc recalculée à la volée depuis le dernier import à chaque
// affichage plutôt que lue depuis kpi.records.
function DistributionView({ kpi }) {
  const [data, setData] = useState(undefined); // undefined = chargement, null = erreur/absent
  const [error, setError] = useState('');
  const [periodIndex, setPeriodIndex] = useState(0);

  useEffect(() => {
    setData(undefined);
    setError('');
    api
      .get(`/kpis/${kpi.id}/distribution`)
      .then(({ data }) => {
        setData(data);
        setPeriodIndex(Math.max(0, data.periods.length - 1));
      })
      .catch((err) => {
        setData(null);
        setError(err.response?.data?.error || 'Impossible de charger la répartition.');
      });
  }, [kpi.id]);

  if (data === undefined) {
    return <div className="h-48 animate-pulse rounded-md bg-slate-100" />;
  }

  if (!data || data.periods.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-center text-sm text-slate-400">
        {error || 'Aucune donnée importée pour ce KPI.'}
      </div>
    );
  }

  const period = data.periods[periodIndex];
  const chartData = Object.entries(period.grouped_counts).map(([name, count]) => ({ name, count }));

  return (
    <div>
      {data.periods.length > 1 && (
        <select
          value={periodIndex}
          onChange={(e) => setPeriodIndex(Number(e.target.value))}
          className="mb-2 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700"
        >
          {data.periods.map((p, index) => (
            <option key={index} value={index}>
              {p.period_label}
            </option>
          ))}
        </select>
      )}
      <div className="h-48 lg:h-56 2xl:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={GRID_COLOR} vertical={false} />
            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: MUTED_COLOR, fontSize: 11 }} />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: MUTED_COLOR, fontSize: 11 }} width={44} allowDecimals={false} />
            <Tooltip
              formatter={(val) => [val, kpi.calculation_config?.group_by_column || 'Nombre de lignes']}
              contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#e2e8f0' }}
            />
            <Bar dataKey="count" fill={LINE_COLOR} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-center text-xs text-slate-400">
        {period.rows_total} ligne{period.rows_total > 1 ? 's' : ''} — {data.import.file_name || 'dernier import'}
      </p>
    </div>
  );
}

// Panneau "preuve" ouvert au clic sur un point du graphique de tendance : le calcul en
// langage clair, puis les lignes brutes de kpi_raw_rows qui l'ont produit — colonnes
// dynamiques (clés de row_data), paginées côté backend, export CSV complet (toutes les
// pages, pas seulement celle affichée).
export function RecordProofModal({ kpi, record, onClose }) {
  const currentUser = useCurrentUser();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const pageSize = 20;

  useEffect(() => {
    setData(null);
    setError('');
    api
      .get(`/kpis/${kpi.id}/records/${record.id}/proof`, { params: { page, page_size: pageSize } })
      .then(({ data }) => setData(data))
      .catch((err) => setError(err.response?.data?.error || 'Impossible de charger le détail de ce calcul.'));
  }, [kpi.id, record.id, page]);

  async function handleExportCsv() {
    if (!data) return;
    setExporting(true);
    try {
      const allRows = [];
      let currentPage = 1;
      let total = data.rows_total;
      while (allRows.length < total) {
        const { data: pageData } = await api.get(`/kpis/${kpi.id}/records/${record.id}/proof`, {
          params: { page: currentPage, page_size: 200 },
        });
        if (pageData.rows.length === 0) break;
        allRows.push(...pageData.rows);
        total = pageData.rows_total;
        currentPage += 1;
      }
      const columns = data.columns.map((col) => ({ key: col, label: col }));
      const rows = allRows.map((row) =>
        Object.fromEntries(
          data.columns.map((col) => [col, row.row_data[col] === null || row.row_data[col] === undefined ? '' : String(row.row_data[col])])
        )
      );
      await exportTableCsv(
        `${sanitizeFilename(kpi.name)}-preuve-${record.period_date}.csv`,
        `Preuve — ${kpi.name}`,
        columns,
        rows,
        { generatedBy: currentUser?.full_name, subtitle: `Période : ${record.period_date} · ${allRows.length} ligne${allRows.length > 1 ? 's' : ''}` }
      );
    } finally {
      setExporting(false);
    }
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.rows_total / data.page_size)) : 1;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="max-h-[90vh] w-full overflow-y-auto overflow-x-hidden rounded-t-xl bg-white p-5 sm:max-w-2xl sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Détail du calcul</h2>
            <p className="text-sm text-slate-500">
              {kpi.name} — {formatPeriodShort(record.period_date, kpi.frequency)}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

        {!error && !data && (
          <div className="space-y-2">
            {[0, 1, 2].map((key) => (
              <div key={key} className="h-8 animate-pulse rounded-md bg-slate-100" />
            ))}
          </div>
        )}

        {data && (
          <>
            <div className="mb-3 rounded-md border border-slate-200 bg-slate-50 p-3">
              <p className="text-sm font-medium text-slate-700">{data.description}</p>
              <p className="mt-1 text-xs text-slate-500">
                Import : {data.import.file_name || 'fichier'} — {formatDate(data.import.imported_at)} par{' '}
                {data.import.imported_by_user?.full_name || 'un utilisateur'}
              </p>
            </div>

            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs text-slate-500">
                {data.rows_total} ligne{data.rows_total > 1 ? 's' : ''} au total
              </p>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exporting}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <Download size={14} />
                {exporting ? 'Export...' : 'Exporter en CSV'}
              </button>
            </div>

            <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                  <tr>
                    {data.columns.map((col) => (
                      <th key={col} className="whitespace-nowrap px-2 py-1.5 font-medium">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.rows.map((row) => (
                    <tr key={row.row_index}>
                      {data.columns.map((col) => (
                        <td key={col} className="whitespace-nowrap px-2 py-1.5 text-slate-600">
                          {row.row_data[col] === null || row.row_data[col] === undefined || row.row_data[col] === ''
                            ? '—'
                            : String(row.row_data[col])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}

// Point de données custom : recharts appelle ce rendu pour chaque index le long d'une Line,
// même quand cette série n'a pas de valeur à cette période (trous entre séries qui ne
// partagent pas exactement les mêmes périodes) — d'où la garde sur `value`.
function SeriesDot({ cx, cy, payload, seriesLabel, color, clickable, onSelect }) {
  if (cx === undefined || cy === undefined) return null;
  const value = payload?.[seriesLabel];
  if (value === undefined || value === null) return null;
  const record = payload.__records?.[seriesLabel];
  return (
    <circle
      cx={cx}
      cy={cy}
      r={4}
      strokeWidth={2}
      stroke="#ffffff"
      fill={color}
      style={clickable && record ? { cursor: 'pointer' } : undefined}
      onClick={
        clickable && record
          ? (event) => {
              event.stopPropagation();
              onSelect(record);
            }
          : undefined
      }
    />
  );
}

// Volontairement minimal (titre + priorité/échéance) : la cause racine et les actions se
// rédigent ensuite sur la fiche CAPA elle-même, comme pour les autres flux "créer une CAPA
// depuis X" de l'application.
export function CreateCapaFromKpiModal({ kpi, onClose, onCreated }) {
  const [title, setTitle] = useState(`KPI hors objectif — ${kpi.name}`);
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { data } = await api.post(`/kpis/${kpi.id}/create-capa`, { title, priority, due_date: dueDate || undefined });
      onCreated(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de créer cette CAPA.');
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full max-w-md rounded-t-xl bg-white p-5 sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Créer une CAPA</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {error && <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Titre</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Priorité</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            >
              <option value="low">Basse</option>
              <option value="medium">Modérée</option>
              <option value="high">Majeure</option>
              <option value="critical">Critique</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Échéance (optionnel)</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
          >
            {submitting ? 'Création...' : 'Créer la CAPA'}
          </button>
        </form>
      </div>
    </div>
  );
}

// Libellés des modules alimentant un KPI automatique (miroir de MODULE_KPI_SOURCES côté
// backend — deux repos séparés).
const MODULE_KPI_LABELS = {
  capa: 'CAPA',
  nonconforming_output: 'Non-conformités',
  complaint: 'Réclamations',
  accident: 'Accidents',
  customer_satisfaction: 'Satisfaction client',
  audit: 'Audits',
  audit_finding: 'Audits internes',
  training_record: 'Formations',
  competence: 'Formations',
  competence_person: 'Formations',
  risk: 'Risques',
  supplier: 'Fournisseurs',
  supplier_evaluation: 'Fournisseurs',
  document: 'Documents',
  haccp_hazard: 'HACCP',
  haccp_monitoring: 'HACCP',
  pdca: 'PDCA',
  management_review_action: 'Revues de direction',
  document_workflow: 'Documents',
};

export function KpiCard({
  kpi,
  canManage,
  isMenuOpen,
  onToggleMenu,
  onEdit,
  onCopy,
  onDelete,
  onMove,
  onOpenRecordModal,
  onOpenBulkRecordModal,
  onDeleteRecord,
  onOpenImportModal,
  onOpenConfigModal,
  onOpenManualSeriesModal,
  onViewProof,
  onOpenCapaModal,
  onRecompute,
  recomputing,
  isSelected,
  onToggleSelect,
  // Page dédiée (/kpis/:id) : la carte démarre dépliée, sans case de sélection.
  fullPage = false,
  // Incrémenté par la page dédiée à chaque mutation de relevé, pour refetcher l'historique.
  historyRefreshKey = 0,
}) {
  const currentUser = useCurrentUser();
  const [showDetails, setShowDetails] = useState(Boolean(fullPage));
  const [showHistory, setShowHistory] = useState(Boolean(fullPage));
  const [showChart, setShowChart] = useState(Boolean(fullPage));
  const [chartType, setChartType] = useState('line'); // 'line' | 'bar'
  const [showImports, setShowImports] = useState(false);
  const [imports, setImports] = useState(null);
  const [importsLoading, setImportsLoading] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportError, setExportError] = useState('');
  const [moduleEvidence, setModuleEvidence] = useState(null);
  const [moduleEvidenceLoading, setModuleEvidenceLoading] = useState(false);
  const [moduleEvidenceError, setModuleEvidenceError] = useState('');
  const records = [...kpi.records].sort((a, b) => (a.period_date > b.period_date ? 1 : -1));
  const seriesConfigs = kpi.calculation_configs || [];
  const seriesById = new Map(seriesConfigs.map((c) => [c.id, c]));
  // Une valeur éditée à la main se détache de sa série (config_id remis à null côté backend) :
  // on lui garde une étiquette générique, distincte des noms de série réels s'il y en a
  // plusieurs (sinon le libellé "Valeur" suffit, comme avant le multi-série).
  const manualLabel = seriesConfigs.length > 1 ? 'Valeur manuelle' : 'Valeur';
  function labelForRecord(record) {
    if (record.config_id) return seriesById.get(record.config_id)?.label || 'Série';
    return manualLabel;
  }
  const configLabels = seriesConfigs.map((c) => c.label);
  const presentLabels = new Set(records.map(labelForRecord));
  // Ordre fixe : d'abord les séries dans leur ordre de création (couleur stable d'un
  // rendu à l'autre), puis les libellés hors-série (ex. saisie manuelle) à la fin.
  const orderedLabels = [
    ...configLabels.filter((label) => presentLabels.has(label)),
    ...[...presentLabels].filter((label) => !configLabels.includes(label)),
  ];
  const showMultiSeries = orderedLabels.length > 1;

  // Pivote les enregistrements (une ligne par valeur) en un point par période, avec une
  // colonne par série — c'est le format attendu par recharts pour tracer plusieurs `<Line>`
  // sur un même graphique. `__records` garde la ligne d'origine pour le clic → preuve.
  const chartDataByPeriod = new Map();
  records.forEach((record) => {
    const key = record.period_date;
    if (!chartDataByPeriod.has(key)) chartDataByPeriod.set(key, { period_date: key, __records: {} });
    const entry = chartDataByPeriod.get(key);
    const label = labelForRecord(record);
    entry[label] = record.value;
    entry.__records[label] = record;
  });
  const chartData = Array.from(chartDataByPeriod.values());

  const targetDirection = kpi.target_direction || 'min';
  // Statut par série (moyenne des KPI_RECENT_WINDOW dernières périodes DE CETTE SÉRIE, pas de
  // tout le KPI) comparée à l'objectif de cette série : le sien si elle est paramétrée à part
  // (unité + cible + sens, voir lib/kpiSeriesSettings.js), sinon celui du KPI. `average`
  // (affiché à côté) reste la moyenne SUR TOUTE LA VIE de la série, volontairement distincte de
  // celle utilisée ici pour le statut — même principe que averageValue/status plus bas (moyenne
  // récente) vs. l'historique complet du graphique. Mono-série : toujours les valeurs du KPI.
  const settingsByLabel = new Map(
    orderedLabels.map((label) => [
      label,
      resolveSeriesSettings(kpi, showMultiSeries ? seriesConfigs.find((c) => c.label === label) : null),
    ])
  );
  const averagesByLabel = orderedLabels.map((label, i) => {
    const settings = settingsByLabel.get(label);
    const seriesRecords = records.filter((r) => labelForRecord(r) === label);
    const values = seriesRecords.map((r) => r.value).filter((v) => typeof v === 'number' && !Number.isNaN(v));
    const recentSeriesRecords = [...seriesRecords].sort((a, b) => (a.period_date < b.period_date ? -1 : 1)).slice(-KPI_RECENT_WINDOW);
    const recentAverage =
      recentSeriesRecords.length > 0
        ? Number((recentSeriesRecords.reduce((sum, r) => sum + r.value, 0) / recentSeriesRecords.length).toFixed(2))
        : null;
    const maxVal = values.length > 0 ? Math.max(...values) : null;
    const minVal = values.length > 0 ? Math.min(...values) : null;
    return {
      label,
      color: SERIES_COLORS[i % SERIES_COLORS.length],
      average: values.length > 0 ? Number((values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(2)) : null,
      maxVal,
      minVal,
      settings,
      status: getKpiStatus(recentAverage, settings.target, settings.direction),
    };
  });
  // Chaque série a son objectif : celui du KPI (série globale) ne concerne plus le KPI que si au
  // moins une série le suit — sinon on n'affiche pas un objectif qui ne s'applique à aucune.
  const someSeriesFollowsKpi = !showMultiSeries || averagesByLabel.some(({ settings }) => !settings.custom);
  // La valeur mise en avant sur la carte est la moyenne des KPI_RECENT_WINDOW dernières
  // périodes enregistrées (jamais la dernière valeur seule, qui peut être un pic isolé, ni
  // toute la vie du KPI, qui dilue une mauvaise tendance récente derrière un vieil historique
  // bon). Le graphique en dessous continue d'afficher chaque période, y compris les anciennes.
  const recentRecords = [...records].sort((a, b) => (a.period_date < b.period_date ? -1 : 1)).slice(-KPI_RECENT_WINDOW);
  const hasValues = records.length > 0;
  const allNumericValues = records.map((r) => r.value).filter((v) => typeof v === 'number' && !Number.isNaN(v));
  const singleMaxVal = !showMultiSeries && allNumericValues.length > 0 ? Math.max(...allNumericValues) : null;
  const singleMinVal = !showMultiSeries && allNumericValues.length > 0 ? Math.min(...allNumericValues) : null;
  const averageValue =
    !showMultiSeries && recentRecords.length > 0 ? Number((recentRecords.reduce((sum, r) => sum + r.value, 0) / recentRecords.length).toFixed(2)) : null;
  const previousRecords = records.slice(0, Math.max(0, records.length - recentRecords.length));
  const previousAverage = !showMultiSeries && previousRecords.length > 0 ? Number((previousRecords.reduce((sum, record) => sum + record.value, 0) / previousRecords.length).toFixed(2)) : null;
  const status = showMultiSeries ? 'neutral' : getKpiStatus(averageValue, kpi.target, targetDirection);
  const StatusIcon = status === 'good' ? CheckCircle2 : status === 'warning' ? AlertTriangle : status === 'bad' ? AlertCircle : null;
  const hasTarget = kpi.target !== null && kpi.target !== undefined;
  const hasEnoughForChart = chartData.length >= 2;
  const isImportBased = kpi.calculation_type === 'import';
  const isModuleBased = kpi.calculation_type === 'module';
  const isSnapshot = isModuleBased && seriesConfigs[0]?.period_column === '__snapshot__';
  const isCountGrouped = seriesConfigs.length === 1 && seriesConfigs[0].calc_type === 'count_grouped';
  const latestRecord = records[records.length - 1];

  // Domaine Y du grand graphique : toujours inclure les objectifs (celui du KPI + ceux des
  // séries personnalisées), sinon la ligne d'objectif sort du cadre dès que toutes les
  // valeurs sont en dessous (ou au-dessus) de la cible. Légère marge (5 %) pour que la ligne
  // ne soit pas collée au bord.
  const referenceTargets = [
    ...(hasTarget && someSeriesFollowsKpi ? [kpi.target] : []),
    ...averagesByLabel
      .filter(({ settings }) => settings.custom && settings.target !== null && settings.target !== undefined)
      .map(({ settings }) => settings.target),
  ];
  const chartYDomain = [
    (dataMin) => {
      const min = Math.min(0, dataMin, ...referenceTargets);
      return min < 0 ? min * 1.05 : min;
    },
    (dataMax) => {
      const max = Math.max(dataMax, ...referenceTargets);
      return max > 0 ? max * 1.05 : max;
    },
  ];

  async function loadModuleEvidence() {
    if (!latestRecord?.id) {
      setModuleEvidenceError('La preuve sera disponible après un nouveau recalcul.');
      return;
    }
    setModuleEvidenceLoading(true);
    setModuleEvidenceError('');
    try {
      const { data } = await api.get(`/kpis/${kpi.id}/records/${latestRecord.id}/module-proof`);
      setModuleEvidence(data);
    } catch (err) {
      setModuleEvidenceError(err.response?.data?.error || 'Impossible de charger les données prises en compte.');
    } finally {
      setModuleEvidenceLoading(false);
    }
  }

  function exportModuleEvidence() {
    if (!moduleEvidence) return;
    const columns = [...new Set(moduleEvidence.rows.flatMap((row) => Object.keys(row.row_data || {})))];
    const lines = [['Ligne', 'Prise en compte', ...columns.map(evidenceColumnLabel)], ...moduleEvidence.rows.map((row) => [row.row_index, row.included ? 'Oui' : 'Non', ...columns.map((column) => evidenceValueLabel(row.row_data?.[column], column))])];
    const csv = lines.map((line) => line.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(';')).join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }));
    link.download = `${sanitizeFilename(kpi.name)}-donnees-prises-en-compte.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function loadImportsIfNeeded() {
    if (imports !== null || importsLoading) return;
    setImportsLoading(true);
    api
      .get(`/kpis/${kpi.id}/imports`)
      .then(({ data }) => setImports(data))
      .catch(() => setImports([]))
      .finally(() => setImportsLoading(false));
  }

  function handleSeriesPointClick(record) {
    if (record) onViewProof(kpi, record);
  }

  async function handleExportXlsx() {
    setExportMenuOpen(false);
    setExportError('');
    setExportingXlsx(true);
    try {
      await exportKpiHistoryXlsx(kpi, chartType);
    } catch {
      setExportError("Impossible d'exporter l'Excel avec graphique.");
    } finally {
      setExportingXlsx(false);
    }
  }

  function buildDataExportPayload() {
    const sortedRecords = [...kpi.records].sort((a, b) => (a.period_date < b.period_date ? 1 : -1));
    const columns = [
      { key: 'period_date', label: 'Période' },
      { key: 'series', label: 'Série' },
      { key: 'value', label: 'Valeur' },
      { key: 'unit', label: 'Unité' },
      { key: 'source', label: 'Source' },
      { key: 'comment', label: 'Commentaire' },
    ];
    const rows = sortedRecords.map((record) => ({
      period_date: formatDate(record.period_date),
      series: labelForRecord(record),
      value: record.value,
      unit: record.config_id && seriesConfigs.length > 1
        ? resolveSeriesSettings(kpi, seriesById.get(record.config_id)).unit
        : kpi.unit || '',
      source: SOURCE_LABELS[record.source] || record.source,
      comment: record.comment || '',
    }));
    return { columns, rows, subtitle: `${sortedRecords.length} valeur${sortedRecords.length > 1 ? 's' : ''}` };
  }

  async function handleExportDataWord() {
    setExportMenuOpen(false);
    const { columns, rows, subtitle } = buildDataExportPayload();
    await exportToWord(`${sanitizeFilename(kpi.name)}-valeurs.docx`, kpi.name, columns, rows, {
      generatedBy: currentUser?.full_name,
      subtitle,
    });
  }

  return (
    <div className={fullPage ? '' : 'rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-4'}>
      <div className="flex flex-col items-start gap-3 lg:flex-row">
        <div className="flex w-full min-w-0 flex-1 items-start gap-2">
          {canManage && onToggleSelect && (
            <input
              type="checkbox"
              checked={isSelected}
              onChange={onToggleSelect}
              className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-primary focus:ring-primary"
            />
          )}
          {fullPage ? (
            // Page dédiée : pas de bouton replier/déplier, juste l'objectif et les badges —
            // le nom est déjà le h1 de la page, tout le détail est affiché en dessous.
            <div className="min-w-0 flex-1 self-center">
              {hasTarget && someSeriesFollowsKpi && (
                <p className="text-sm font-medium text-slate-700">
                  Objectif : {targetDirection === 'max' ? '≤' : '≥'} {kpi.target} {kpi.unit || ''}
                </p>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {!showMultiSeries && StatusIcon && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${KPI_STATUS_BADGE_STYLES[status]}`}
                  >
                    <StatusIcon size={11} aria-hidden="true" />
                    {KPI_STATUS_LABELS[status]}
                  </span>
                )}
                {kpi.frequency && (
                  <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                    {FREQUENCY_LABELS[kpi.frequency] || kpi.frequency}
                  </span>
                )}
                {isModuleBased && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700">
                    <RefreshCw size={11} aria-hidden="true" />
                    Auto — {MODULE_KPI_LABELS[kpi.source_module] || kpi.source_module}
                  </span>
                )}
                {isSnapshot && (
                  <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
                    photo à date
                  </span>
                )}
              </div>
            </div>
          ) : (
          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            aria-expanded={showDetails}
            aria-label={`${showDetails ? 'Replier' : 'Afficher'} les détails de ${kpi.name}`}
            className="flex min-w-0 flex-1 items-start justify-between gap-3 rounded-md text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <div className="min-w-0">
              <p className="break-words font-medium text-slate-900">{kpi.name}</p>
              {hasTarget && someSeriesFollowsKpi && (
                <p className="text-sm text-slate-500">
                  Objectif : {targetDirection === 'max' ? '≤' : '≥'} {kpi.target} {kpi.unit || ''}
                </p>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {!showMultiSeries && StatusIcon && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${KPI_STATUS_BADGE_STYLES[status]}`}
                  >
                    <StatusIcon size={11} />
                    {KPI_STATUS_LABELS[status]}
                  </span>
                )}
                {kpi.frequency && (
                  <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                    {FREQUENCY_LABELS[kpi.frequency] || kpi.frequency}
                  </span>
                )}
                {isModuleBased && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700">
                    <RefreshCw size={11} />
                    Auto — {MODULE_KPI_LABELS[kpi.source_module] || kpi.source_module}
                  </span>
                )}
                {isSnapshot && (
                  <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
                    photo à date
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span className={`text-sm font-semibold ${KPI_STATUS_STYLES[status]}`}>
                  {showMultiSeries ? `${orderedLabels.length} séries` : averageValue === null ? 'Aucune valeur' : `${averageValue} ${kpi.unit || ''}`}
                </span>
                <span className="text-xs text-slate-400">{records.length} relevé{records.length > 1 ? 's' : ''}</span>
              </div>
              <p className="mt-2 text-xs font-medium text-primary">
                {showDetails ? 'Replier les détails' : 'Ouvrir : graphique et données'}
              </p>
              {!showDetails && (
                <p className="mt-1 text-xs text-slate-600">
                  Excel avec graphique : menu « Excel / Word », sans ouvrir la carte.
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2 self-center">
              {hasEnoughForChart && orderedLabels.length > 0 && (
                <div className="h-10 w-20 sm:h-12 sm:w-28" role="img" aria-label={`Tendance sur ${chartData.length} périodes`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 4, right: 2, bottom: 4, left: 2 }}>
                      {orderedLabels.map((label) => (
                        <YAxis
                          key={label}
                          yAxisId={label}
                          dataKey={label}
                          domain={[
                            (dataMin) => Math.min(0, dataMin, settingsByLabel.get(label)?.target ?? Infinity),
                            (dataMax) => Math.max(0, dataMax, settingsByLabel.get(label)?.target ?? -Infinity),
                          ]}
                          hide
                        />
                      ))}
                      {orderedLabels.map((label, index) => {
                        const target = settingsByLabel.get(label)?.target;
                        return target === null || target === undefined ? null : (
                          <ReferenceLine
                            key={`target-${label}`}
                            y={target}
                            yAxisId={label}
                            stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
                            strokeOpacity={0.55}
                          />
                        );
                      })}
                      {orderedLabels.map((label, index) => (
                        <Line
                          key={label}
                          type="linear"
                          dataKey={label}
                          yAxisId={label}
                          stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
                          strokeWidth={2}
                          connectNulls
                          dot={false}
                          activeDot={false}
                          isAnimationActive={false}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
              {showDetails ? <ChevronUp size={16} className="text-primary" /> : <ChevronDown size={16} className="text-primary" />}
            </div>
          </button>
          )}
        </div>

        <div className="flex shrink-0 items-start gap-1 self-end lg:self-auto">
          <div className="relative">
            {canManage && <ShareRecordPanel resourceType="kpi" resourceId={kpi.id} compact />}
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              aria-label="Exporter Excel / Word"
              aria-expanded={exportMenuOpen}
              className="flex min-h-[40px] items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              <Download size={18} />
              {exportingXlsx ? 'Export Excel…' : 'Excel / Word'}
              <ChevronDown size={13} />
            </button>

            {exportMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setExportMenuOpen(false)} />
                <div className="absolute right-0 top-full z-20 mt-1 w-56 overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg">
                  <button
                    type="button"
                    onClick={handleExportXlsx}
                    disabled={exportingXlsx}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
                  >
                    <FileSpreadsheet size={14} />
                    {exportingXlsx ? 'Exportation…' : 'Excel avec graphique'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportDataWord}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <FileType size={14} />
                    Exporter les données (Word)
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Toujours au moins une entrée : Modifier/Déplacer/Supprimer si canManage, "Séries de
              calcul" pour un KPI import, "Séries (courbes)" pour un KPI manuel — ces deux
              derniers ouverts à tout rôle, comme la saisie manuelle elle-même (POST
              /:id/records n'a pas de garde de rôle côté backend). */}
          <div className="relative">
            <button
              type="button"
              onClick={() => onToggleMenu(kpi.id)}
              aria-label="Actions"
              aria-expanded={isMenuOpen}
              className="flex min-h-[40px] items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              <MoreVertical size={18} />
              Actions
            </button>

            {isMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => onToggleMenu(null)} />
                <div className="absolute right-0 top-full z-20 mt-1 w-48 overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMenu(null);
                        onEdit(kpi);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil size={14} />
                      Modifier
                    </button>
                  )}
                  {isImportBased && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMenu(null);
                        onOpenConfigModal(kpi);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Settings size={14} />
                      Séries de calcul
                    </button>
                  )}
                  {!isImportBased && !isModuleBased && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMenu(null);
                        onOpenManualSeriesModal(kpi);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Settings size={14} />
                      Séries (courbes)
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMenu(null);
                        onCopy(kpi);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Copy size={14} />
                      Dupliquer (avec séries)
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMenu(null);
                        onMove(kpi);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <FolderInput size={14} />
                      Déplacer
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMenu(null);
                        onDelete(kpi);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={14} />
                      Supprimer
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {showDetails && (
        <>
      {exportError && <p className="mt-1 text-xs text-red-600">{exportError}</p>}
      {isModuleBased && (
        <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-2.5">
          <button
            type="button"
            onClick={() => (moduleEvidence ? setModuleEvidence(null) : loadModuleEvidence())}
            className="text-xs font-medium text-primary underline underline-offset-2 hover:text-primary-700"
          >
            {moduleEvidenceLoading ? 'Chargement des lignes…' : moduleEvidence ? 'Masquer les données prises en compte' : 'Voir les données prises en compte'}
          </button>
          {moduleEvidenceError && <p className="mt-2 text-xs text-red-600">{moduleEvidenceError}</p>}
          {moduleEvidence && (
            <div className="mt-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{moduleEvidence.rows_total} lignes analysées</span>
                <span>{moduleEvidence.rows.filter((row) => row.included).length} retenues</span>
                <button type="button" onClick={exportModuleEvidence} className="font-medium text-primary underline underline-offset-2">Exporter les lignes</button>
              </div>
              <div className="mt-2 max-h-80 overflow-auto rounded border border-slate-200 bg-white">
                <table className="min-w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-slate-500"><tr><th className="px-2 py-1.5">Ligne</th><th className="px-2 py-1.5">Prise en compte</th>{[...new Set(moduleEvidence.rows.flatMap((row) => Object.keys(row.row_data || {})))].map((column) => <th key={column} className="px-2 py-1.5">{evidenceColumnLabel(column)}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">{moduleEvidence.rows.map((row) => <tr key={row.row_index} className={row.included ? '' : 'bg-red-50 text-slate-400'}><td className="px-2 py-1.5">{row.row_index}</td><td className="px-2 py-1.5">{row.included ? 'Oui' : 'Non'}</td>{[...new Set(moduleEvidence.rows.flatMap((item) => Object.keys(item.row_data || {})))].map((column) => <td key={column} className="max-w-48 whitespace-nowrap px-2 py-1.5">{evidenceValueLabel(row.row_data?.[column], column)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {!hasValues ? (
          <span className={`text-sm ${KPI_STATUS_STYLES.neutral}`}>Aucune valeur enregistrée.</span>
        ) : showMultiSeries ? (
          <div className="flex w-full flex-col gap-2">
            {averagesByLabel.map(({ label, color, average, maxVal, minVal, settings, status: seriesStatus }) => {
              const SeriesStatusIcon =
                seriesStatus === 'good' ? CheckCircle2 : seriesStatus === 'warning' ? AlertTriangle : seriesStatus === 'bad' ? AlertCircle : null;
              return (
                <div key={label} className="flex flex-wrap items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                  <span className="whitespace-nowrap text-xs text-slate-500">{label}</span>
                  <span className="whitespace-nowrap text-sm font-semibold text-slate-900">
                    {average !== null ? `${average} ${settings.unit}` : '—'}
                  </span>
                  {(maxVal !== null || minVal !== null) && (
                    <div className="inline-flex items-center gap-2 rounded-md bg-slate-100/80 px-2 py-0.5 text-xs text-slate-600">
                      {maxVal !== null && (
                        <span className="inline-flex items-center gap-0.5" title="Pic le plus haut">
                          <ArrowUp size={12} className="text-emerald-600 stroke-[2.5]" />
                          <span className="text-[11px] text-slate-400">Haut :</span>
                          <span className="font-medium text-slate-800">{maxVal} {settings.unit}</span>
                        </span>
                      )}
                      {maxVal !== null && minVal !== null && <span className="text-slate-300">·</span>}
                      {minVal !== null && (
                        <span className="inline-flex items-center gap-0.5" title="Pic le plus bas">
                          <ArrowDown size={12} className="text-rose-600 stroke-[2.5]" />
                          <span className="text-[11px] text-slate-400">Bas :</span>
                          <span className="font-medium text-slate-800">{minVal} {settings.unit}</span>
                        </span>
                      )}
                    </div>
                  )}
                  {settings.custom && (
                    <span className="whitespace-nowrap text-xs text-slate-500">Objectif : {formatTarget(settings)}</span>
                  )}
                  {SeriesStatusIcon && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${KPI_STATUS_BADGE_STYLES[seriesStatus]}`}
                    >
                      <SeriesStatusIcon size={12} />
                      {KPI_STATUS_LABELS[seriesStatus]}
                    </span>
                  )}
                </div>
              );
            })}
            <span className="whitespace-nowrap text-xs text-slate-400">(moyennes)</span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`whitespace-nowrap text-2xl font-semibold ${KPI_STATUS_STYLES[status]}`}>
              {averageValue} {kpi.unit || ''}
            </span>
            <span className="whitespace-nowrap text-xs text-slate-400">(moyenne)</span>
            {(singleMaxVal !== null || singleMinVal !== null) && (
              <div className="inline-flex items-center gap-2 rounded-md bg-slate-100/80 px-2 py-1 text-xs text-slate-600">
                {singleMaxVal !== null && (
                  <span className="inline-flex items-center gap-0.5" title="Pic le plus haut">
                    <ArrowUp size={13} className="text-emerald-600 stroke-[2.5]" />
                    <span className="text-[11px] text-slate-400">Haut :</span>
                    <span className="font-semibold text-slate-800">{singleMaxVal} {kpi.unit || ''}</span>
                  </span>
                )}
                {singleMaxVal !== null && singleMinVal !== null && <span className="text-slate-300">·</span>}
                {singleMinVal !== null && (
                  <span className="inline-flex items-center gap-0.5" title="Pic le plus bas">
                    <ArrowDown size={13} className="text-rose-600 stroke-[2.5]" />
                    <span className="text-[11px] text-slate-400">Bas :</span>
                    <span className="font-semibold text-slate-800">{singleMinVal} {kpi.unit || ''}</span>
                  </span>
                )}
              </div>
            )}
            {StatusIcon && (
              <span className={`flex items-center gap-1 whitespace-nowrap text-xs font-medium ${KPI_STATUS_STYLES[status]}`}>
                <StatusIcon size={14} />
                {KPI_STATUS_LABELS[status]}
              </span>
            )}
            {status === 'bad' && (
              kpi.linked_capa ? (
                <Link
                  to={`/capas/${kpi.linked_capa.id}`}
                  className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                >
                  <ClipboardCheck size={13} />
                  Voir la CAPA liée — {kpi.linked_capa.number}
                </Link>
              ) : (
                canManage && (
                  <button
                    type="button"
                    onClick={() => onOpenCapaModal(kpi)}
                    className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-primary px-2 py-1 text-xs font-medium text-primary hover:bg-primary/5"
                  >
                    <ClipboardCheck size={13} />
                    Créer une CAPA
                  </button>
                )
              )
            )}
          </div>
        )}
        {isModuleBased ? (
          canManage && (
            <button
              type="button"
              onClick={() => onRecompute(kpi)}
              disabled={recomputing}
              className="flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw size={14} className={recomputing ? 'animate-spin' : ''} />
              {recomputing ? 'Calcul...' : 'Actualiser'}
            </button>
          )
        ) : isImportBased ? (
          <button
            type="button"
            onClick={() => onOpenImportModal(kpi)}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload size={14} />
            Importer un fichier
          </button>
        ) : (
          <div className="flex flex-wrap gap-2">
            {!fullPage && (
              <button type="button" onClick={() => onOpenRecordModal(kpi, null)} className="flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"><Plus size={14} />Saisir une valeur</button>
            )}
            <button type="button" onClick={() => onOpenBulkRecordModal(kpi)} className="flex shrink-0 items-center gap-1.5 rounded-md border border-primary/40 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/5"><Upload size={14} />Saisie en masse</button>
          </div>
        )}
      </div>

      {showDetails && isModuleBased && (
        <AuditReading
          current={averageValue}
          unit={kpi.unit}
          target={kpi.target}
          direction={targetDirection}
          status={status === 'neutral' ? 'neutral' : status}
          period={`Moyenne des ${recentRecords.length} derniers relevés`}
          comparisonLabel="Moyenne des relevés précédents"
          comparisonValue={previousAverage}
          evidenceCount={latestRecord?.calculation_metadata?.rows_total}
        />
      )}

      <div className="mt-4 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {fullPage ? (
            <h2 className="flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-slate-900">
              <BarChart3 size={15} aria-hidden="true" />
              Graphique
              <span className="font-normal text-slate-400">({chartData.length} période{chartData.length > 1 ? 's' : ''})</span>
            </h2>
          ) : (
          <button
            type="button"
            onClick={() => setShowChart((prev) => !prev)}
            aria-expanded={showChart}
            aria-controls={`kpi-chart-${kpi.id}`}
            className="flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            {showChart ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            <BarChart3 size={15} />
            {showChart ? 'Masquer le graphique' : 'Voir le graphique'}
            <span className="font-normal text-slate-400">({chartData.length} période{chartData.length > 1 ? 's' : ''})</span>
          </button>
          )}

          {showChart && !isCountGrouped && hasEnoughForChart && (
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium text-slate-600">
              <button
                type="button"
                onClick={() => setChartType('line')}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                  chartType === 'line'
                    ? 'bg-white text-primary font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Afficher sous forme de courbe"
              >
                <LineChartIcon size={14} />
                <span>Courbe</span>
              </button>
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                  chartType === 'bar'
                    ? 'bg-white text-primary font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Afficher sous forme de bâtons"
              >
                <BarChart3 size={14} />
                <span>Bâtons</span>
              </button>
            </div>
          )}
        </div>

        {showChart && (
          <div id={`kpi-chart-${kpi.id}`} className="mt-3 bg-white">
            {isCountGrouped ? (
              <DistributionView kpi={kpi} />
            ) : (
              <div className={fullPage ? 'h-72 lg:h-[26rem]' : 'h-48 lg:h-56 2xl:h-64'}>
                {hasEnoughForChart ? (
                  <>
                    <ResponsiveContainer width="100%" height="100%">
                      {chartType === 'bar' ? (
                        <BarChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                          <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                          <XAxis
                            dataKey="period_date"
                            tickFormatter={(date) => formatPeriodShort(date, kpi.frequency)}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: MUTED_COLOR, fontSize: 11 }}
                          />
                          <YAxis domain={chartYDomain} axisLine={false} tickLine={false} tick={{ fill: MUTED_COLOR, fontSize: 11 }} width={52} />
                          <Tooltip
                            formatter={(val, name) => [`${val} ${settingsByLabel.get(name)?.unit ?? kpi.unit ?? ''}`, name]}
                            labelFormatter={(label) => formatDate(label)}
                            contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#e2e8f0' }}
                          />
                          {hasTarget && someSeriesFollowsKpi && (
                            <ReferenceLine
                              y={kpi.target}
                              stroke={TARGET_COLOR}
                              strokeWidth={2}
                              label={{ value: 'Objectif', position: 'insideTopRight', fontSize: 11, fill: TARGET_COLOR }}
                            />
                          )}
                          {averagesByLabel
                            .filter(({ settings }) => settings.custom && settings.target !== null)
                            .map(({ label, color, settings }) => (
                              <ReferenceLine
                                key={`target-${label}`}
                                y={settings.target}
                                stroke={color}
                                strokeWidth={2}
                                strokeOpacity={0.7}
                                label={{ value: `Objectif ${label}`, position: 'insideBottomRight', fontSize: 10, fill: color }}
                              />
                            ))}
                          {orderedLabels.map((label, i) => {
                            const color = SERIES_COLORS[i % SERIES_COLORS.length];
                            return (
                              <Bar
                                key={label}
                                dataKey={label}
                                name={label}
                                fill={color}
                                radius={[4, 4, 0, 0]}
                                cursor={isImportBased ? 'pointer' : undefined}
                                onClick={
                                  isImportBased
                                    ? (entry) => {
                                        const rec = entry?.__records?.[label];
                                        if (rec) handleSeriesPointClick(rec);
                                      }
                                    : undefined
                                }
                              />
                            );
                          })}
                          {showMultiSeries && <Legend wrapperStyle={{ fontSize: 11 }} />}
                        </BarChart>
                      ) : (
                        <LineChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                          <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                          <XAxis
                            dataKey="period_date"
                            tickFormatter={(date) => formatPeriodShort(date, kpi.frequency)}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: MUTED_COLOR, fontSize: 11 }}
                          />
                          <YAxis domain={chartYDomain} axisLine={false} tickLine={false} tick={{ fill: MUTED_COLOR, fontSize: 11 }} width={52} />
                          <Tooltip
                            formatter={(val, name) => [`${val} ${settingsByLabel.get(name)?.unit ?? kpi.unit ?? ''}`, name]}
                            labelFormatter={(label) => formatDate(label)}
                            contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#e2e8f0' }}
                          />
                          {hasTarget && someSeriesFollowsKpi && (
                            <ReferenceLine
                              y={kpi.target}
                              stroke={TARGET_COLOR}
                              strokeWidth={2}
                              label={{ value: 'Objectif', position: 'insideTopRight', fontSize: 11, fill: TARGET_COLOR }}
                            />
                          )}
                          {averagesByLabel
                            .filter(({ settings }) => settings.custom && settings.target !== null)
                            .map(({ label, color, settings }) => (
                              <ReferenceLine
                                key={`target-${label}`}
                                y={settings.target}
                                stroke={color}
                                strokeWidth={2}
                                strokeOpacity={0.7}
                                label={{ value: `Objectif ${label}`, position: 'insideBottomRight', fontSize: 10, fill: color }}
                              />
                            ))}
                          {orderedLabels.map((label, i) => {
                            const color = SERIES_COLORS[i % SERIES_COLORS.length];
                            return (
                              <Line
                                key={label}
                                type="monotone"
                                dataKey={label}
                                name={label}
                                stroke={color}
                                strokeWidth={2}
                                connectNulls={false}
                                dot={({ key: _key, ...dotProps }) => (
                                  <SeriesDot
                                    key={`${label}-${dotProps.payload.period_date}`}
                                    {...dotProps}
                                    seriesLabel={label}
                                    color={color}
                                    clickable={isImportBased}
                                    onSelect={handleSeriesPointClick}
                                  />
                                )}
                                activeDot={{ r: 6 }}
                              />
                            );
                          })}
                          {showMultiSeries && <Legend wrapperStyle={{ fontSize: 11 }} />}
                        </LineChart>
                      )}
                    </ResponsiveContainer>
                    {isImportBased && (
                      <p className="mt-1 text-center text-xs text-slate-400">Cliquez sur un point pour voir le détail</p>
                    )}
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-slate-400">
                    Pas assez de données pour un graphique
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {!isCountGrouped && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          {fullPage ? (
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <History size={15} aria-hidden="true" />
              Historique des relevés et export Excel
            </h2>
          ) : (
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            aria-expanded={showHistory}
            aria-controls={`kpi-history-${kpi.id}`}
            className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            {showHistory ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            {showHistory ? 'Masquer l’historique et l’export Excel' : 'Historique et export Excel'}
          </button>
          )}
          {!showHistory && !fullPage && (
            <p className="mt-1 text-xs text-slate-600">
              Ouvrez ce panneau pour consulter tous les relevés et télécharger l’Excel avec graphique.
            </p>
          )}

          {showHistory && (
            <div id={`kpi-history-${kpi.id}`} className="mt-2">
              <RecordHistoryTable
                kpi={kpi}
                canManage={canManage && !isModuleBased}
                onEditRecord={(record) => onOpenRecordModal(kpi, record)}
                onDeleteRecord={(record) => onDeleteRecord(kpi, record)}
                chartType={chartType}
                refreshKey={historyRefreshKey}
              />
            </div>
          )}
        </div>
      )}

      {isImportBased && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => {
              setShowImports((prev) => !prev);
              loadImportsIfNeeded();
            }}
            aria-expanded={showImports}
            className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            {showImports ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            <History size={14} />
            Historique des imports
          </button>

          {showImports && (
            <div className="mt-2">
              <ImportsHistoryTable imports={imports} kpi={kpi} />
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
}

const KPI_STATUS_ICONS = { good: CheckCircle2, warning: AlertTriangle, bad: AlertCircle };

// Ligne compacte de la liste des KPI : toute la ligne est un lien vers la page dédiée du KPI
// (/kpis/:id). Le détail (graphique, historique, imports…) ne vit plus que sur cette page
// dédiée — la liste reste légère et lisible même avec des dizaines de KPI.
function KpiListRow({
  kpi,
  canManage,
  isSelected,
  onToggleSelect,
  isMenuOpen,
  onToggleMenu,
  onEdit,
  onCopy,
  onMove,
  onDelete,
}) {
  const summary = getKpiOverviewSummary(kpi);
  const StatusIcon = KPI_STATUS_ICONS[summary.status];
  const isModuleBased = kpi.calculation_type === 'module';
  const hasTarget = kpi.target !== null && kpi.target !== undefined;
  const valueLabel = summary.multiSeries
    ? `${summary.seriesCount} séries`
    : summary.average === null
      ? 'Aucune valeur'
      : `${summary.average} ${kpi.unit || ''}`.trim();

  function closeMenuThen(action) {
    onToggleMenu(null);
    action(kpi);
  }

  return (
    <li className="relative flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm transition-colors focus-within:border-primary/50 hover:border-primary/50 hover:shadow sm:gap-3">
      {canManage && (
        <input
          type="checkbox"
          checked={isSelected}
          onChange={onToggleSelect}
          aria-label={`Sélectionner le KPI ${kpi.name}`}
          className="h-4 w-4 shrink-0 rounded border-slate-300 text-primary focus:ring-primary"
        />
      )}
      <Link
        to={`/kpis/${kpi.id}`}
        aria-label={`Ouvrir la page du KPI ${kpi.name} — ${valueLabel}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-md py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-slate-900">{kpi.name}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            {StatusIcon ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${KPI_STATUS_BADGE_STYLES[summary.status]}`}
              >
                <StatusIcon size={11} aria-hidden="true" />
                {KPI_STATUS_LABELS[summary.status]}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-500">
                Pas encore évalué
              </span>
            )}
            {kpi.frequency && (
              <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-500">
                {FREQUENCY_LABELS[kpi.frequency] || kpi.frequency}
              </span>
            )}
            {isModuleBased && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 font-medium text-violet-700">
                <RefreshCw size={11} aria-hidden="true" />
                Auto — {MODULE_KPI_LABELS[kpi.source_module] || kpi.source_module}
              </span>
            )}
          </div>
        </div>
        <div className="hidden shrink-0 text-right sm:block">
          <p className={`text-sm font-semibold ${KPI_STATUS_STYLES[summary.status]}`}>{valueLabel}</p>
          <p className="text-xs text-slate-500">
            {hasTarget
              ? `Objectif ${(kpi.target_direction || 'min') === 'max' ? '≤' : '≥'} ${kpi.target} ${kpi.unit || ''}`.trim()
              : `${summary.recordCount} relevé${summary.recordCount > 1 ? 's' : ''}`}
          </p>
          {summary.latestDate && <p className="text-xs text-slate-400">Dernier relevé : {formatDate(summary.latestDate)}</p>}
        </div>
        {summary.sparkSeries && summary.sparkSeries.length > 0 && (
          <div className="hidden md:block">
            <Sparkline series={summary.sparkSeries} target={kpi.target} status={summary.status} />
          </div>
        )}
        <ChevronRight size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
      </Link>
      {canManage && (
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => onToggleMenu(kpi.id)}
            aria-label={`Actions pour le KPI ${kpi.name}`}
            aria-expanded={isMenuOpen}
            aria-haspopup="menu"
            className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <MoreVertical size={17} aria-hidden="true" />
          </button>
          {isMenuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => onToggleMenu(null)} />
              <div
                role="menu"
                aria-label={`Actions pour ${kpi.name}`}
                className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-md border border-slate-200 bg-white py-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => closeMenuThen(onEdit)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <Pencil size={14} aria-hidden="true" />
                  Modifier
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => closeMenuThen(onCopy)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <Copy size={14} aria-hidden="true" />
                  Dupliquer
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => closeMenuThen(onMove)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <FolderInput size={14} aria-hidden="true" />
                  Déplacer
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => closeMenuThen(onDelete)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  Supprimer
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function FolderTile({ folder, canManage, onOpen, onRename, onDelete }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="group relative flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-primary hover:shadow-md">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-1 flex-col items-start gap-2.5 text-left focus:outline-none"
      >
        <div className="flex w-full items-center justify-between">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-white">
            <Folder size={22} className="transition-transform group-hover:scale-110" />
          </div>
          <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition-colors group-hover:bg-primary/15 group-hover:text-primary">
            <span>Ouvrir</span>
            <ChevronRight size={12} />
          </span>
        </div>
        <span className="line-clamp-2 break-words text-sm font-semibold text-slate-900 group-hover:text-primary">
          {folder.name}
        </span>
      </button>

      {canManage && (
      <div className="relative mt-2 self-end">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((prev) => !prev);
          }}
          aria-label="Actions sur le dossier"
          aria-expanded={menuOpen}
          title="Options du dossier"
          className="flex min-h-[40px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-700"
        >
          <MoreVertical size={16} />
          Options
        </button>

        {menuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
            <div className="absolute right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onRename();
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil size={13} className="text-slate-500" />
                Renommer
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete();
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
              >
                <Trash2 size={13} className="text-red-500" />
                Supprimer
              </button>
            </div>
          </>
        )}
      </div>
      )}
    </div>
  );
}

// Modale propre pour dupliquer un KPI avec ses séries sans les données
// Remplace window.prompt() qui n'est pas supporté dans les webviews / certains navigateurs.
export function CopyKpiModal({ kpi, onClose, onCopied }) {
  const [name, setName] = useState(`${kpi.name} (copie)`);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const finalName = name.trim();
    if (!finalName) {
      setError('Le nom du KPI est requis.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const { data: created } = await api.post(`/kpis/${kpi.id}/copy`, { name: finalName });
      onCopied(created);
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de copier ce KPI.');
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full rounded-t-xl bg-white p-5 sm:max-w-md sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Dupliquer le KPI</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        <p className="mb-4 text-xs text-slate-500">
          Toutes les séries et configurations du KPI « {kpi.name} » seront dupliquées à l'identique, sans aucune donnée ni relevé existant.
        </p>

        {error && (
          <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Nom du nouveau KPI</label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Taux de service (copie)"
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {submitting ? 'Duplication...' : 'Dupliquer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Création (folder === 'new') ou renommage (folder === l'objet dossier) — même formulaire,
// le dossier parent est toujours celui actuellement parcouru, jamais choisi ici.
function FolderFormModal({ folder, parentId, onClose, onSaved }) {
  const isEditing = Boolean(folder && folder !== 'new');
  const [name, setName] = useState(isEditing ? folder.name : '');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    // onSaved() volontairement hors du try : voir KpiFormModal pour l'incident de référence —
    // un bug du handler parent ne doit jamais se faire passer pour un échec de l'appel API.
    let data;
    try {
      ({ data } = isEditing
        ? await api.patch(`/kpi-folders/${folder.id}`, { name })
        : await api.post('/kpi-folders', { name, parent_id: parentId || undefined }));
    } catch (err) {
      setError(err.response?.data?.error || `Impossible ${isEditing ? 'de renommer' : 'de créer'} le dossier.`);
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    onSaved(data, isEditing);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full rounded-t-xl bg-white p-5 sm:max-w-sm sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{isEditing ? 'Renommer le dossier' : 'Nouveau dossier'}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {error && (
          <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Nom</label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {submitting ? 'Enregistrement...' : isEditing ? 'Renommer' : 'Créer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Sélecteur de dossier de destination pour déplacer un KPI existant — même principe de
// navigation (dossiers cliquables + fil d'Ariane) que la page principale, en plus compact.
export function MoveKpiModal({ kpi, onClose, onMoved }) {
  const [pickerFolderId, setPickerFolderId] = useState(kpi.folder_id || null);
  const [breadcrumb, setBreadcrumb] = useState([]);
  const [folders, setFolders] = useState([]);
  const [loadingFolders, setLoadingFolders] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingFolders(true);
    Promise.all([
      api.get('/kpi-folders', { params: { parent_id: pickerFolderId || 'root' } }),
      pickerFolderId ? api.get(`/kpi-folders/${pickerFolderId}/breadcrumb`) : Promise.resolve({ data: [] }),
    ])
      .then(([foldersRes, breadcrumbRes]) => {
        if (cancelled) return;
        setFolders(foldersRes.data);
        setBreadcrumb(breadcrumbRes.data);
      })
      .catch(() => {
        if (!cancelled) {
          setFolders([]);
          setBreadcrumb([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFolders(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pickerFolderId]);

  const alreadyHere = (kpi.folder_id || null) === (pickerFolderId || null);

  async function handleConfirm() {
    setError('');
    setSubmitting(true);
    try {
      const { data } = await api.patch(`/kpis/${kpi.id}`, { folder_id: pickerFolderId });
      onMoved(data);
    } catch {
      setError('Impossible de déplacer ce KPI.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="flex max-h-[85vh] w-full flex-col rounded-t-xl bg-white p-5 sm:max-w-md sm:rounded-xl sm:p-6">
        <div className="mb-2 flex items-center justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900">Déplacer</h2>
            <p className="truncate text-sm text-slate-500">{kpi.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="shrink-0 p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {error && (
          <p className="mb-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

        <FolderBreadcrumb breadcrumb={breadcrumb} onNavigate={setPickerFolderId} rootLabel="Tous les KPI" />

        <div className="mt-3 flex-1 overflow-y-auto overflow-x-hidden rounded-md border border-slate-100">
          {loadingFolders ? (
            <p className="py-6 text-center text-sm text-slate-400">Chargement...</p>
          ) : folders.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">Aucun sous-dossier ici.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setPickerFolderId(folder.id)}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <Folder size={16} className="shrink-0 text-primary" />
                  <span className="min-w-0 truncate">{folder.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || alreadyHere}
            className="flex-1 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
          >
            {submitting ? 'Déplacement...' : alreadyHere ? 'Déjà ici' : 'Déplacer ici'}
          </button>
        </div>
      </div>
    </div>
  );
}

function CompareChartModal({ kpis, onClose }) {
  const series = kpis.slice(0, SERIES_COLORS.length).map((kpi, i) => {
    const byPeriod = new Map();
    (kpi.records || [])
      .filter((r) => r.value !== null && r.value !== undefined)
      .forEach((r) => {
        const cur = byPeriod.get(r.period_date) || { sum: 0, n: 0 };
        cur.sum += Number(r.value);
        cur.n += 1;
        byPeriod.set(r.period_date, cur);
      });
    const values = [...byPeriod.entries()]
      .map(([period_date, { sum, n }]) => ({ period_date, value: sum / n }))
      .sort((a, b) => (a.period_date > b.period_date ? 1 : -1));
    return {
      id: kpi.id,
      name: kpi.name,
      unit: kpi.unit || '',
      color: SERIES_COLORS[i % SERIES_COLORS.length],
      values,
    };
  });

  const units = [...new Set(series.map((s) => s.unit))];
  const sameUnit = units.length === 1;
  const [indexed, setIndexed] = useState(!sameUnit);

  const periods = [...new Set(series.flatMap((s) => s.values.map((v) => v.period_date)))].sort();
  const data = periods.map((period_date) => {
    const row = { period_date };
    series.forEach((s) => {
      const pt = s.values.find((v) => v.period_date === period_date);
      if (!pt) return;
      if (indexed) {
        const base = s.values.find((v) => v.value !== 0)?.value;
        row[s.id] = base ? Number(((pt.value / base) * 100).toFixed(1)) : null;
      } else {
        row[s.id] = pt.value;
      }
    });
    return row;
  });

  const enoughData = data.length >= 2 && series.some((s) => s.values.length >= 2);
  const frequency = kpis[0]?.frequency;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="max-h-[90vh] w-full overflow-y-auto overflow-x-hidden rounded-t-xl bg-white p-5 sm:max-w-3xl sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            Comparer {series.length} indicateur{series.length > 1 ? 's' : ''}
          </h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {kpis.length > SERIES_COLORS.length && (
          <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
            {kpis.length} sélectionnés — seuls les {SERIES_COLORS.length} premiers sont tracés.
          </p>
        )}

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIndexed(false)}
            disabled={!sameUnit}
            title={sameUnit ? '' : 'Unités différentes : indisponible'}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
              !indexed ? 'border-primary bg-primary/10 text-primary' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Valeurs réelles
          </button>
          <button
            type="button"
            onClick={() => setIndexed(true)}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              indexed ? 'border-primary bg-primary/10 text-primary' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Base 100
          </button>
        </div>

        {!sameUnit && (
          <p className="mb-3 text-xs text-slate-400">
            Unités différentes ({units.filter(Boolean).join(', ') || '—'}) : comparaison en base 100 (1ᵉʳ point = 100).
          </p>
        )}

        {enoughData ? (
          <div className="h-72 lg:h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis
                  dataKey="period_date"
                  tickFormatter={(d) => formatPeriodShort(d, frequency)}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: MUTED_COLOR, fontSize: 11 }}
                />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: MUTED_COLOR, fontSize: 11 }} width={44} />
                <Tooltip
                  labelFormatter={(l) => formatDate(l)}
                  formatter={(val, id) => {
                    const s = series.find((x) => x.id === id);
                    return [indexed ? `${val} (base 100)` : `${val} ${s?.unit || ''}`.trim(), s?.name || id];
                  }}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#e2e8f0' }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} formatter={(id) => series.find((x) => x.id === id)?.name || id} />
                {series.map((s) => (
                  <Line
                    key={s.id}
                    type="monotone"
                    dataKey={s.id}
                    stroke={s.color}
                    strokeWidth={2}
                    connectNulls
                    dot={{ r: 3 }}
                    activeDot={{ r: 6 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-12 text-center text-sm text-slate-500">
            Pas assez de valeurs pour tracer une comparaison — il faut au moins 2 périodes.
          </p>
        )}
      </div>
    </div>
  );
}

export default function Kpis() {
  const currentUser = useCurrentUser();
  const canManage = isManagerRole(currentUser?.role);
  const [kpis, setKpis] = useState([]);
  const [allTenantKpis, setAllTenantKpis] = useState([]);
  const [allFolders, setAllFolders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formModal, setFormModal] = useState(null); // null fermé, 'new' création, objet kpi édition
  const [openMenuId, setOpenMenuId] = useState(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [generatingReportXlsx, setGeneratingReportXlsx] = useState(false);
  const [exportingSelectionPdf, setExportingSelectionPdf] = useState(false);
  const [exportingSelectionXlsx, setExportingSelectionXlsx] = useState(false);
  // Dans l'URL (?folder=...), jamais un simple useState : sinon ouvrir des dossiers imbriqués
  // ne crée aucune entrée d'historique et le retour natif du navigateur/téléphone saute par-
  // dessus toute la navigation (voir lib/useFolderNavigation.js, même raisonnement — Kpis.jsx
  // garde sa propre implémentation, antérieure à ce hook partagé).
  const [searchParams, setSearchParams] = useSearchParams();
  const currentFolderId = searchParams.get('folder') || null;
  const [breadcrumb, setBreadcrumb] = useState([]); // ancêtres du dossier courant, racine → courant
  const [folders, setFolders] = useState([]); // sous-dossiers directs du dossier courant
  const [foldersLoading, setFoldersLoading] = useState(true);
  const folderRequestRef = useRef(0);
  const [folderModal, setFolderModal] = useState(null); // null fermé, 'new' création, objet dossier édition
  const [moveModal, setMoveModal] = useState(null); // le kpi en cours de déplacement, ou null
  const [copyModal, setCopyModal] = useState(null); // le kpi en cours de duplication, ou null
  const [categories, setCategories] = useState([]);
  const users = useUsers();
  const [selectedIds, setSelectedIds] = useState([]);
  const [isBulkMoveModalOpen, setIsBulkMoveModalOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [kpiPage, setKpiPage] = useState(1);
  const [kpiPageSize, setKpiPageSize] = useState(KPI_PAGE_SIZE);

  function toggleSelect(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function handleBulkMoved() {
    setIsBulkMoveModalOpen(false);
    setSelectedIds([]);
    loadKpis(currentFolderId);
  }

  async function handleBulkDelete() {
    if (
      !window.confirm(
        `Supprimer définitivement ${selectedIds.length} KPI sélectionné(s) ? Cette action supprimera aussi toutes leurs valeurs enregistrées, et est irréversible.`
      )
    ) {
      return;
    }
    try {
      await api.delete('/kpis/bulk', { data: { ids: selectedIds } });
      setKpis((prev) => prev.filter((kpi) => !selectedIds.includes(kpi.id)));
      setSelectedIds([]);
      loadAllTenantKpis();
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de supprimer ces KPI.');
    }
  }

  async function loadKpis(folderId, requestId = folderRequestRef.current) {
    if (requestId === folderRequestRef.current) setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/kpis', { params: { folder_id: folderId || 'root' } });
      if (requestId === folderRequestRef.current) {
        setKpis(data);
        loadAllTenantKpis();
      }
    } catch {
      if (requestId === folderRequestRef.current) setError('Impossible de charger les KPIs.');
    } finally {
      if (requestId === folderRequestRef.current) setLoading(false);
    }
  }

  async function loadAllTenantKpis() {
    try {
      const { data } = await api.get('/kpis');
      setAllTenantKpis(data);
    } catch {
      setAllTenantKpis([]);
    }
  }

  async function loadAllFolders() {
    try {
      const { data } = await api.get('/kpi-folders', { params: { include_all: 'true' } });
      setAllFolders(data);
    } catch {
      setAllFolders([]);
    }
  }

  async function loadFolders(folderId, requestId = folderRequestRef.current) {
    if (requestId === folderRequestRef.current) setFoldersLoading(true);
    try {
      const { data } = await api.get('/kpi-folders', { params: { parent_id: folderId || 'root' } });
      if (requestId === folderRequestRef.current) setFolders(data);
    } catch {
      if (requestId === folderRequestRef.current) setFolders([]);
    } finally {
      if (requestId === folderRequestRef.current) setFoldersLoading(false);
    }
  }

  async function loadBreadcrumb(folderId, requestId = folderRequestRef.current) {
    if (!folderId) {
      if (requestId === folderRequestRef.current) setBreadcrumb([]);
      return;
    }
    try {
      const { data } = await api.get(`/kpi-folders/${folderId}/breadcrumb`);
      if (requestId === folderRequestRef.current) setBreadcrumb(data);
    } catch {
      if (requestId === folderRequestRef.current) setBreadcrumb([]);
    }
  }

  useEffect(() => {
    const requestId = ++folderRequestRef.current;
    setSelectedIds([]);
    loadKpis(currentFolderId, requestId);
    loadFolders(currentFolderId, requestId);
    loadBreadcrumb(currentFolderId, requestId);
  }, [currentFolderId]);

  function loadKpiCategories() {
    api
      .get('/module-categories', { params: { resource_type: 'kpi' } })
      .then(({ data }) => setCategories(data))
      .catch(() => {});
  }

  useEffect(() => {
    loadKpiCategories();
    loadAllTenantKpis();
    loadAllFolders();
  }, []);


  function navigateToFolder(folderId) {
    setOpenMenuId(null);
    setSelectedIds([]);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (folderId) {
        next.set('folder', folderId);
      } else {
        next.delete('folder');
      }
      return next;
    });
  }

  function handleFolderSaved(folder, isEditingFolder) {
    setFolders((prev) => {
      const next = isEditingFolder ? prev.map((f) => (f.id === folder.id ? folder : f)) : [...prev, folder];
      return [...next].sort((a, b) => a.name.localeCompare(b.name));
    });
    setAllFolders((prev) =>
      isEditingFolder ? prev.map((item) => (item.id === folder.id ? { ...item, ...folder } : item)) : [...prev, folder]
    );
    setFolderModal(null);
  }

  async function handleDeleteFolder(folder) {
    if (
      !window.confirm(
        `Supprimer le dossier "${folder.name}" et tous ses sous-dossiers ? Les KPI qu'ils contiennent ne seront pas supprimés : ils reviendront à la racine.`
      )
    ) {
      return;
    }

    try {
      await api.delete(`/kpi-folders/${folder.id}`);
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      loadAllFolders();
      loadAllTenantKpis();
    } catch {
      setError('Impossible de supprimer ce dossier.');
    }
  }

  function handleKpiMoved(updatedKpi) {
    setKpis((prev) =>
      (updatedKpi.folder_id || null) === (currentFolderId || null)
        ? prev.map((k) => (k.id === updatedKpi.id ? { ...k, ...updatedKpi } : k))
        : prev.filter((k) => k.id !== updatedKpi.id)
    );
    loadAllTenantKpis();
    setMoveModal(null);
  }

  function handleSaved(data, isEditing) {
    if (isEditing) {
      // PATCH ne renvoie pas les records : on fusionne pour ne pas les perdre.
      setKpis((prev) => prev.map((kpi) => (kpi.id === data.id ? { ...kpi, ...data } : kpi)));
    } else {
      setKpis((prev) => [...prev, { ...data, records: [] }]);
    }
    loadAllTenantKpis();
    setFormModal(null);
  }

  async function handleDelete(kpi) {
    if (
      !window.confirm(
        `Supprimer le KPI "${kpi.name}" ? Cette action supprimera aussi toutes les valeurs enregistrées.`
      )
    ) {
      return;
    }

    try {
      await api.delete(`/kpis/${kpi.id}`);
      setKpis((prev) => prev.filter((item) => item.id !== kpi.id));
      loadAllTenantKpis();
    } catch {
      setError('Impossible de supprimer ce KPI.');
    }
  }

  function handleCopyKpi(kpi) {
    setCopyModal(kpi);
  }

  function toggleMenu(id) {
    setOpenMenuId((prev) => (prev === id ? null : id));
  }

  // Même schéma que le certificat de signature (DocumentDetail.jsx) : ouvre le PDF dans un
  // nouvel onglet plutôt qu'un téléchargement forcé, pour permettre un aperçu avant impression.
  // Toujours TOUT le tenant, organisé par dossier (voir GET /kpis/report côté backend) — pas
  // limité au dossier actuellement affiché à l'écran : un rapport d'audit doit couvrir
  // l'ensemble des KPI, jamais juste ce qui est ouvert au moment du clic.
  async function handleGenerateReport() {
    const tab = openBlankTab();
    setError('');
    setGeneratingReport(true);
    try {
      const response = await api.get('/kpis/report', { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      if (tab) tab.location.href = url;
    } catch {
      tab?.close();
      setError('Impossible de générer le rapport.');
    } finally {
      setGeneratingReport(false);
    }
  }

  // Même portée que handleGenerateReport (tout le tenant, organisé par dossier), format Excel
  // côté backend (?format=xlsx, voir GET /kpis/report) : un classeur avec l'historique complet
  // des relevés (pas seulement la fenêtre récente affichée sur le PDF), pour qui veut
  // filtrer/trier les données brutes.
  async function handleGenerateReportXlsx() {
    setError('');
    setGeneratingReportXlsx(true);
    try {
      await getXlsxDownload('/kpis/report', { format: 'xlsx' }, `rapport-kpis-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch {
      setError('Impossible de générer le rapport.');
    } finally {
      setGeneratingReportXlsx(false);
    }
  }

  // Contrairement à handleGenerateReport/handleGenerateReportXlsx (toujours tout le tenant, par
  // choix explicite), ces deux-là exportent uniquement les KPI cochés dans la barre de
  // sélection — ?ids= sur GET /kpis/report (voir kpis.js).
  async function handleExportSelectionPdf() {
    const tab = openBlankTab();
    setError('');
    setExportingSelectionPdf(true);
    try {
      const response = await api.get('/kpis/report', { params: { ids: selectedIds.join(',') }, responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      if (tab) tab.location.href = url;
    } catch {
      tab?.close();
      setError('Impossible de générer le rapport.');
    } finally {
      setExportingSelectionPdf(false);
    }
  }

  async function handleExportSelectionXlsx() {
    setError('');
    setExportingSelectionXlsx(true);
    try {
      await getXlsxDownload(
        '/kpis/report',
        { format: 'xlsx', ids: selectedIds.join(',') },
        `rapport-kpis-${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } catch {
      setError('Impossible de générer le rapport.');
    } finally {
      setExportingSelectionXlsx(false);
    }
  }

  const { sorted: sortedKpis, sortKey, direction, setSortKey, toggleSort } = useSort(
    kpis,
    getKpiSortValue,
    'latest_date',
    'desc'
  );
  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const filteredKpis = sortedKpis.filter((kpi) => {
    const matchesSearch =
      !normalizedSearchTerm ||
      [kpi.name, kpi.unit].some((value) => String(value || '').toLowerCase().includes(normalizedSearchTerm));
    const matchesStatus = statusFilter === 'all' || getKpiOverviewStatus(kpi) === statusFilter;
    return matchesSearch && matchesStatus;
  });
  const statusCounts = kpis.reduce(
    (counts, kpi) => {
      counts.all += 1;
      counts[getKpiOverviewStatus(kpi)] += 1;
      return counts;
    },
    { all: 0, good: 0, warning: 0, bad: 0, neutral: 0 }
  );
  const hasActiveKpiFilter = Boolean(normalizedSearchTerm) || statusFilter !== 'all';
  const totalKpiPages = Math.max(1, Math.ceil(filteredKpis.length / kpiPageSize));
  const visibleKpis = filteredKpis.slice((kpiPage - 1) * kpiPageSize, kpiPage * kpiPageSize);
  const kpiPagination = (
    <Pagination
      page={kpiPage}
      totalPages={totalKpiPages}
      onPageChange={setKpiPage}
      totalItems={filteredKpis.length}
      pageSize={kpiPageSize}
      onPageSizeChange={(pageSize) => {
        setKpiPageSize(pageSize);
        setKpiPage(1);
      }}
      itemLabel="KPI"
    />
  );

  useEffect(() => {
    setKpiPage(1);
  }, [currentFolderId, normalizedSearchTerm, statusFilter]);

  useEffect(() => {
    if (kpiPage > totalKpiPages) setKpiPage(totalKpiPages);
  }, [kpiPage, totalKpiPages]);

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">KPIs</h1>
        <div className="flex flex-wrap gap-2">
          <ExportMenu
            onExportPdf={handleGenerateReport}
            exportingPdf={generatingReport}
            onExportXlsx={handleGenerateReportXlsx}
            exportingXlsx={generatingReportXlsx}
          />
          {currentUser?.role === 'admin' && (
            <button
              type="button"
              onClick={() => setIsManageCategoriesOpen(true)}
              className="flex flex-1 items-center justify-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:flex-none"
            >
              <FolderCog size={18} />
              Gérer les catégories
            </button>
          )}
          {canManage && (
            <Link
              to="/kpis/modules"
              className="flex flex-1 items-center justify-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:flex-none"
            >
              <RefreshCw size={18} />
              Indicateurs des modules
            </Link>
          )}
          <button
            type="button"
            onClick={() => setFormModal('new')}
            className="flex flex-1 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700 sm:flex-none"
          >
            <Plus size={18} />
            Nouveau KPI
          </button>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-600">
        « Exporter » en haut génère le rapport de tous les KPI, tous dossiers confondus.
        Chaque KPI a désormais sa page dédiée : ouvrez-la d’un clic sur sa ligne pour le graphique,
        l’historique et les exports individuels.
      </p>
      <PageGuide id="kpis" />
      <KpiDashboard
        kpis={scopedDashboard.kpis}
        canManage={canManage}
        onNewKpi={() => setFormModal('new')}
        scopeLabel={currentFolderId ? breadcrumb[breadcrumb.length - 1]?.name || 'Dossier' : null}
        folderCount={scopedDashboard.folderCount}
      />

      <FolderBreadcrumb breadcrumb={breadcrumb} onNavigate={navigateToFolder} rootLabel="Tous les KPI" />

      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <label className="relative block min-w-0 flex-1 lg:max-w-md">
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <span className="sr-only">Rechercher un KPI</span>
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Rechercher par nom ou unité..."
              className="w-full rounded-md border border-slate-300 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </label>
          <SortSelect
            options={KPI_SORT_OPTIONS}
            sortKey={sortKey}
            direction={direction}
            onChangeKey={setSortKey}
            onToggleDirection={() => toggleSort(sortKey)}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Filtrer les KPI par statut">
          {[
            { key: 'all', label: 'Tous' },
            { key: 'bad', label: "Hors objectif" },
            { key: 'warning', label: 'À surveiller' },
            { key: 'good', label: 'Objectif atteint' },
            { key: 'neutral', label: 'Non évalués' },
          ].map((filter) => (
            <button
              key={filter.key}
              type="button"
              onClick={() => setStatusFilter(filter.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === filter.key
                  ? 'border-primary bg-primary text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-primary/40 hover:text-primary'
              }`}
              aria-pressed={statusFilter === filter.key}
            >
              {filter.label} <span className="ml-1 opacity-75">{statusCounts[filter.key]}</span>
            </button>
          ))}
          {hasActiveKpiFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('all');
              }}
              className="px-2 py-1.5 text-xs font-medium text-slate-500 underline underline-offset-2 hover:text-slate-700"
            >
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
      )}

      {loading || foldersLoading ? (
        <div className="mt-4 flex w-full flex-col gap-2" aria-busy="true" aria-label="Chargement des KPI">
          {[0, 1, 2, 3, 4, 5].map((key) => (
            <div key={key} className="h-20 animate-pulse rounded-lg border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {folders.map((folder) => (
              <FolderTile
                key={folder.id}
                folder={folder}
                canManage={canManage}
                onOpen={() => navigateToFolder(folder.id)}
                onRename={() => setFolderModal(folder)}
                onDelete={() => handleDeleteFolder(folder)}
              />
            ))}
            <button
              type="button"
              onClick={() => setFolderModal('new')}
              className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-4 text-slate-500 transition-colors hover:border-primary/40 hover:text-primary"
            >
              <FolderPlus size={26} />
              <span className="text-sm font-medium">Nouveau dossier</span>
            </button>
          </div>

          {canManage && (
            <SelectAllToggle ids={filteredKpis.map((kpi) => kpi.id)} selectedIds={selectedIds} onChange={setSelectedIds} />
          )}

          {canManage && (
            <BulkSelectionBar
              count={selectedIds.length}
              onMove={() => setIsBulkMoveModalOpen(true)}
              onCompare={selectedIds.length >= 2 ? () => setCompareOpen(true) : undefined}
              onExportPdf={handleExportSelectionPdf}
              exportingPdf={exportingSelectionPdf}
              onExportXlsx={handleExportSelectionXlsx}
              exportingXlsx={exportingSelectionXlsx}
              onDelete={handleBulkDelete}
              onClear={() => setSelectedIds([])}
            />
          )}

          {kpis.length === 0 && folders.length === 0 ? (
            <div className="mt-6 flex flex-col items-center rounded-xl border border-dashed border-slate-300 py-16 text-center">
              <BarChart3 size={40} className="text-slate-300" />
              <p className="mt-4 text-base font-medium text-slate-700">
                {currentFolderId ? 'Ce dossier est vide' : 'Aucun KPI configuré'}
              </p>
              <p className="mt-1 max-w-sm text-sm text-slate-500">
                Créez votre premier indicateur pour commencer à suivre vos performances.
              </p>
              <button
                type="button"
                onClick={() => setFormModal('new')}
                className="mt-5 flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700"
              >
                <Plus size={18} />
                Nouveau KPI
              </button>
            </div>
          ) : kpis.length === 0 ? (
            <p className="mt-6 text-sm text-slate-500">Aucun KPI directement dans ce dossier.</p>
          ) : filteredKpis.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-300 py-12 text-center">
              <Search size={32} className="mx-auto text-slate-300" />
              <p className="mt-3 text-sm font-medium text-slate-700">Aucun KPI ne correspond à ces filtres</p>
              <p className="mt-1 text-sm text-slate-500">Essayez un autre terme ou réinitialisez la recherche.</p>
            </div>
          ) : (
            <>
              <p className="mt-4 text-xs text-slate-500">{filteredKpis.length} KPI au total</p>
              {kpiPagination}
              <ul className="mt-2 flex w-full list-none flex-col gap-2 p-0" aria-label="Liste des KPI">
              {visibleKpis.map((kpi) => (
                <KpiListRow
                  key={kpi.id}
                  kpi={kpi}
                  canManage={canManage}
                  isSelected={selectedIds.includes(kpi.id)}
                  onToggleSelect={() => toggleSelect(kpi.id)}
                  isMenuOpen={openMenuId === kpi.id}
                  onToggleMenu={toggleMenu}
                  onEdit={setFormModal}
                  onCopy={handleCopyKpi}
                  onMove={setMoveModal}
                  onDelete={handleDelete}
                />
              ))}
              </ul>
              {kpiPagination}
            </>
          )}
        </>
      )}

      {formModal && (
        <KpiFormModal
          kpi={formModal === 'new' ? null : formModal}
          folderId={currentFolderId}
          categories={categories}
          users={users}
          onClose={() => setFormModal(null)}
          onSaved={handleSaved}
        />
      )}

      {folderModal && (
        <FolderFormModal
          folder={folderModal}
          parentId={currentFolderId}
          onClose={() => setFolderModal(null)}
          onSaved={handleFolderSaved}
        />
      )}

      {moveModal && <MoveKpiModal kpi={moveModal} onClose={() => setMoveModal(null)} onMoved={handleKpiMoved} />}

      {copyModal && (
        <CopyKpiModal
          kpi={copyModal}
          onClose={() => setCopyModal(null)}
          onCopied={(created) => {
            setCopyModal(null);
            setKpis((prev) => [created, ...prev]);
            loadAllTenantKpis();
          }}
        />
      )}

      {compareOpen && (
        <CompareChartModal
          kpis={kpis.filter((kpi) => selectedIds.includes(kpi.id))}
          onClose={() => setCompareOpen(false)}
        />
      )}

      {isBulkMoveModalOpen && (
        <BulkMoveCategoryModal
          resourceType="kpi"
          endpoint="/kpis/bulk-category"
          categories={categories}
          selectedIds={selectedIds}
          onClose={() => setIsBulkMoveModalOpen(false)}
          onMoved={handleBulkMoved}
        />
      )}

      {isManageCategoriesOpen && (
        <ManageCategoriesModal
          baseUrl="/module-categories"
          resourceType="kpi"
          isAdmin
          onClose={() => setIsManageCategoriesOpen(false)}
          onChanged={loadKpiCategories}
        />
      )}

    </div>
  );
}
