import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Filter,
  FileText,
  Folder,
  GraduationCap,
  List,
  MessageSquareWarning,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  ShieldAlert,
  TableProperties,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useUsers } from '../lib/useUsers.js';
import { exportToPdf, exportToXlsx, exportToWord, exportToDrive } from '../lib/pdfExport.js';
import { isManagerRole } from '../lib/roles.js';
import { useCurrentUser } from '../lib/useCurrentUser.js';
import { useTenant } from '../lib/useTenant.js';
import { resolvePersonalCategoryId } from '../lib/personalCategory.js';
import AutoTextarea from '../components/AutoTextarea.jsx';
import CategoryVisibilityField from '../components/CategoryVisibilityField.jsx';
import BulkSelectionBar from '../components/BulkSelectionBar.jsx';
import SelectAllToggle from '../components/SelectAllToggle.jsx';
import BulkMoveCategoryModal from '../components/BulkMoveCategoryModal.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import PageGuide from '../components/PageGuide.jsx';
import ShareRecordPanel from '../components/ShareRecordPanel.jsx';
import CalendarFeedPanel from '../components/CalendarFeedPanel.jsx';

// pdca : le backend agrège aussi les projets PDCA à échéance dans le planning (voir
// fetchPdcaItems, services/planningItems.js) — bug réel constaté en production (crash de toute
// la page dès qu'un tenant a un projet PDCA avec une date cible) : cette entrée manquait ici,
// TYPE_CONFIG[item.type] valait undefined pour ce type précis. RefreshCw : même icône que
// l'entrée "PDCA" du menu fusionné (voir ImprovementActions.jsx#TABS), pour rester cohérent.
const TYPE_CONFIG = {
  capa: { label: 'CAPA', icon: ClipboardList, className: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500' },
  document: { label: 'Document', icon: FileText, className: 'bg-purple-100 text-purple-700', dot: 'bg-purple-500' },
  training: { label: 'Formation', icon: GraduationCap, className: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  task: { label: 'Tâche', icon: CheckSquare, className: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500' },
  audit: { label: 'Audit', icon: ClipboardCheck, className: 'bg-sky-100 text-sky-700', dot: 'bg-sky-500' },
  complaint: { label: 'Réclamation', icon: MessageSquareWarning, className: 'bg-rose-100 text-rose-700', dot: 'bg-rose-500' },
  risk: { label: 'Risque', icon: ShieldAlert, className: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500' },
  supplier: { label: 'Fournisseur', icon: Truck, className: 'bg-teal-100 text-teal-700', dot: 'bg-teal-500' },
  pdca: { label: 'PDCA', icon: RefreshCw, className: 'bg-fuchsia-100 text-fuchsia-700', dot: 'bg-fuchsia-500' },
  // Action décidée en revue de direction (voir fetchReviewActionItems, services/planningItems.js) : sans cette
  // entrée, TYPE_CONFIG[item.type] vaudrait undefined et ferait planter toute la page (voir le bug PDCA ci-dessus).
  // Revue de direction programmée (brouillon daté) et rappel « à programmer » (voir fetchManagementReviewItems).
  management_review: { label: 'Revue de direction', icon: Users, className: 'bg-cyan-100 text-cyan-700', dot: 'bg-cyan-500' },
  management_review_due: { label: 'Revue à programmer', icon: Users, className: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
  review_action: { label: 'Action de revue', icon: Users, className: 'bg-cyan-100 text-cyan-700', dot: 'bg-cyan-500' },
  register: { label: 'Registre', icon: TableProperties, className: 'bg-teal-100 text-teal-800', dot: 'bg-teal-600' },
};

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const PRIORITY_CONFIG = {
  low: { label: 'Basse', border: 'border-l-slate-300', dot: 'bg-slate-400' },
  normal: { label: 'Normale', border: 'border-l-sky-400', dot: 'bg-sky-500' },
  high: { label: 'Haute', border: 'border-l-amber-400', dot: 'bg-amber-500' },
  urgent: { label: 'Urgente', border: 'border-l-red-500', dot: 'bg-red-600' },
};

const RECURRENCE_LABELS = {
  none: 'Aucune',
  daily: 'Quotidienne',
  weekly: 'Hebdomadaire',
  monthly: 'Mensuelle',
  yearly: 'Annuelle',
};

// Décrit l'intervalle en langage naturel ("Tous les 2 jours", "Toutes les 3 semaines") plutôt
// qu'un simple nombre nu à côté du menu de fréquence, illisible sans contexte — accord de
// genre correct ("semaine" est féminin, contrairement à jour/mois/an).
const RECURRENCE_INTERVAL_TEXT = {
  daily: (n) => ({ prefix: 'Tous les', suffix: n > 1 ? 'jours' : 'jour' }),
  weekly: (n) => ({ prefix: 'Toutes les', suffix: n > 1 ? 'semaines' : 'semaine' }),
  monthly: (n) => ({ prefix: 'Tous les', suffix: 'mois' }),
  yearly: (n) => ({ prefix: 'Tous les', suffix: n > 1 ? 'ans' : 'an' }),
};

function formatDateHeading(dateStr) {
  const label = new Date(`${dateStr}T00:00:00`).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function canEditTask(task, currentUser) {
  if (!task || !currentUser) return false;
  return isManagerRole(currentUser.role) || task.created_by === currentUser.id || task.assigned_to === currentUser.id;
}

function canDeleteTask(task, currentUser) {
  if (!task || !currentUser) return false;
  return isManagerRole(currentUser.role) || task.created_by === currentUser.id;
}

function TaskFormModal({ task, initialDueDate, timezone, users, employees, categories, onClose, onSaved }) {
  const isEditing = Boolean(task);
  const initialSource = task?.assigned_to ? 'user' : task?.assigned_employee_id ? 'employee' : 'none';

  const [title, setTitle] = useState(task?.title || '');
  const [description, setDescription] = useState(task?.description || '');
  const [dueDate, setDueDate] = useState(task?.due_date || initialDueDate || formatIsoDate(new Date()));
  const [startTime, setStartTime] = useState(task?.start_time?.slice(0, 5) || '');
  const [durationMinutes, setDurationMinutes] = useState(task?.duration_minutes || 60);
  const [source, setSource] = useState(initialSource);
  const [personId, setPersonId] = useState(task?.assigned_to || task?.assigned_employee_id || '');
  const [categoryId, setCategoryId] = useState(task?.category_id || '');
  const [isPrivate, setIsPrivate] = useState(Boolean(task?.is_private_to_me));
  const [priority, setPriority] = useState(task?.priority || 'normal');
  const [checklist, setChecklist] = useState(task?.checklist || []);
  // Repliée par défaut pour une nouvelle tâche (un bouton "Ajouter une checklist" explicite à
  // la place — un encadré vide toujours visible parmi tous les autres champs se perdait dans
  // le formulaire) ; ouverte d'emblée si la tâche en a déjà une, jamais cachée sans prévenir.
  const [checklistOpen, setChecklistOpen] = useState((task?.checklist || []).length > 0);
  const [checklistDraft, setChecklistDraft] = useState('');
  const [recurrence, setRecurrence] = useState(task?.recurrence || 'none');
  const [recurrenceInterval, setRecurrenceInterval] = useState(task?.recurrence_interval || 1);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function handleSourceChange(next) {
    setSource(next);
    setPersonId('');
  }

  function handleAddChecklistItem() {
    const text = checklistDraft.trim();
    if (!text) return;
    setChecklist((prev) => [...prev, { text, done: false }]);
    setChecklistDraft('');
  }

  function handleToggleChecklistItem(index) {
    setChecklist((prev) => prev.map((entry, i) => (i === index ? { ...entry, done: !entry.done } : entry)));
  }

  function handleRemoveChecklistItem(index) {
    setChecklist((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    const assignment =
      source === 'user'
        ? { assigned_to: personId, assigned_employee_id: null }
        : source === 'employee'
          ? { assigned_to: null, assigned_employee_id: personId }
          : { assigned_to: null, assigned_employee_id: null };

    let finalCategoryId = categoryId || undefined;
    if (isPrivate) {
      try {
        finalCategoryId = await resolvePersonalCategoryId('task');
      } catch {
        setError('Impossible de préparer la visibilité personnelle.');
        setSubmitting(false);
        return;
      }
    }

    // onSaved() volontairement hors du try : voir Kpis.jsx pour l'incident de référence — un
    // bug dans le callback du parent ne doit jamais se faire passer pour un échec de l'appel API.
    let response;
    try {
      response = isEditing
        ? await api.patch(`/tasks/${task.id}`, {
            title,
            description: description || null,
            due_date: dueDate,
            category_id: finalCategoryId || null,
            priority,
            checklist,
            recurrence,
            recurrence_interval: recurrenceInterval,
            start_time: startTime || null,
            duration_minutes: startTime ? Number(durationMinutes) : null,
            ...assignment,
          })
        : await api.post('/tasks', {
            title,
            description: description || undefined,
            due_date: dueDate,
            category_id: finalCategoryId,
            priority,
            checklist,
            recurrence,
            recurrence_interval: recurrenceInterval,
            start_time: startTime || null,
            duration_minutes: startTime ? Number(durationMinutes) : null,
            ...assignment,
          });
    } catch (err) {
      setError(err.response?.data?.error || "Impossible d'enregistrer cette tâche.");
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    onSaved(response.data);
  }

  const options = source === 'user' ? users : source === 'employee' ? employees : [];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="max-h-[90vh] w-full overflow-y-auto overflow-x-hidden rounded-t-xl bg-white p-5 sm:max-w-md sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{isEditing ? 'Modifier la tâche' : 'Nouvelle tâche'}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {error && (
          <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Heure de début (facultative)</label>
              <input
                type="time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
              />
              <p className="mt-1 text-xs text-slate-500">Fuseau de l’entreprise : {timezone || 'UTC'}</p>
            </div>
            {startTime && (
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Durée (minutes)</label>
                <input
                  type="number"
                  min="5"
                  max="1440"
                  step="5"
                  required
                  value={durationMinutes}
                  onChange={(event) => setDurationMinutes(Number(event.target.value) || 60)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                />
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Description</label>
            <AutoTextarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Échéance</label>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Priorité</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {Object.entries(PRIORITY_CONFIG).map(([value, config]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setPriority(value)}
                  className={`flex items-center justify-center gap-1.5 rounded-md border px-2 py-2 text-sm font-medium transition-colors ${
                    priority === value
                      ? 'border-primary bg-primary/5 text-primary'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${config.dot}`} />
                  {config.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Assigner à</label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { value: 'none', label: 'Personne' },
                { value: 'user', label: 'Un compte' },
                { value: 'employee', label: 'Personnel' },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleSourceChange(option.value)}
                  className={`rounded-md border px-2 py-2 text-sm font-medium transition-colors ${
                    source === option.value
                      ? 'border-primary bg-primary/5 text-primary'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {source !== 'none' && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                {source === 'user' ? 'Utilisateur' : 'Personne'}
              </label>
              <select
                required
                value={personId}
                onChange={(e) => setPersonId(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
              >
                <option value="">Sélectionner...</option>
                {options.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.full_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!checklistOpen ? (
            <button
              type="button"
              onClick={() => setChecklistOpen(true)}
              className="flex items-center gap-1.5 text-sm font-medium text-primary hover:text-primary-700"
            >
              <Plus size={16} />
              Ajouter une checklist
            </button>
          ) : (
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700">Checklist</label>
              {checklist.length > 0 && (
                <span className="text-xs font-medium text-slate-500">
                  {checklist.filter((entry) => entry.done).length}/{checklist.length} terminée
                  {checklist.length > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p className="mb-2 text-xs text-slate-400">
              Décomposez cette tâche en étapes à cocher une par une, directement depuis la liste — sans rouvrir ce formulaire.
            </p>

            {/* Encadré distinct plutôt qu'une liste posée à plat dans le formulaire — pour que
                la checklist se reconnaisse d'un coup d'œil comme un bloc à part entière, avec
                sa propre barre de progression, plutôt qu'un champ de plus parmi d'autres. */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              {checklist.length > 0 && (
                <>
                  <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${(checklist.filter((entry) => entry.done).length / checklist.length) * 100}%` }}
                    />
                  </div>
                  <ul className="mb-2 space-y-0.5">
                    {checklist.map((entry, index) => (
                      <li key={index} className="group flex items-center gap-2 rounded-md px-1 py-1">
                        <button
                          type="button"
                          onClick={() => handleToggleChecklistItem(index)}
                          aria-label={entry.done ? 'Marquer comme à faire' : 'Marquer comme fait'}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                            entry.done ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white'
                          }`}
                        >
                          {entry.done && <Check size={12} />}
                        </button>
                        <span className={`flex-1 text-sm ${entry.done ? 'text-slate-400 line-through' : 'text-slate-700'}`}>
                          {entry.text}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveChecklistItem(index)}
                          aria-label="Supprimer cette ligne"
                          className="p-1 text-slate-300 opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100"
                        >
                          <X size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={checklistDraft}
                  onChange={(e) => setChecklistDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddChecklistItem();
                    }
                  }}
                  placeholder="Ajouter une étape, puis Entrée..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                />
                <button
                  type="button"
                  onClick={handleAddChecklistItem}
                  aria-label="Ajouter cette étape"
                  className="flex shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-600 hover:bg-slate-100"
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
          </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Récurrence</label>
            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
            >
              {Object.entries(RECURRENCE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {recurrence !== 'none' && (
              <div className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                <span>{RECURRENCE_INTERVAL_TEXT[recurrence](recurrenceInterval).prefix}</span>
                <input
                  type="number"
                  min="1"
                  value={recurrenceInterval}
                  onChange={(e) => setRecurrenceInterval(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Intervalle de récurrence"
                  className="w-16 shrink-0 rounded-md border border-slate-300 px-2 py-1.5 text-center text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                />
                <span>{RECURRENCE_INTERVAL_TEXT[recurrence](recurrenceInterval).suffix}</span>
              </div>
            )}
            {recurrence !== 'none' && (
              <p className="mt-1 text-xs text-slate-500">
                À la clôture, une nouvelle tâche est recréée automatiquement à l'échéance suivante.
              </p>
            )}
          </div>

          <CategoryVisibilityField
            categories={categories}
            categoryId={categoryId}
            onCategoryIdChange={setCategoryId}
            isPrivate={isPrivate}
            onIsPrivateChange={setIsPrivate}
          />

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
          >
            {submitting ? 'Enregistrement...' : isEditing ? 'Enregistrer' : 'Créer la tâche'}
          </button>
        </form>
      </div>
    </div>
  );
}

// Construite à partir de getFullYear/getMonth/getDate (jamais toISOString, qui convertit en
// UTC et peut décaler la date d'un jour selon le fuseau du navigateur) — même précaution que
// nextDueDate côté backend.
function formatIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDaysOverdue(dateStr) {
  const today = formatIsoDate(new Date());
  const dueTime = Date.parse(`${dateStr}T00:00:00Z`);
  const todayTime = Date.parse(`${today}T00:00:00Z`);
  return Math.max(1, Math.round((todayTime - dueTime) / 86400000));
}

// Aperçu chiffré calculé sur `items` (le périmètre chargé, scope service compris) plutôt que
// sur `filteredItems` : un total qui bougerait avec les filtres de recherche/type juste
// en-dessous serait déroutant (deux nombres qui se répondent l'un l'autre plutôt qu'un vrai
// point de repère stable). Donne un vrai aperçu d'ensemble avant de plonger dans le détail —
// la page ne se résumait jusqu'ici qu'à une longue liste filtrable, sans vision globale.
function PlanningSummary({ items, overdueOnly, onQuickFilter }) {
  const today = formatIsoDate(new Date());
  const weekEnd = formatIsoDate(new Date(Date.now() + 6 * 24 * 60 * 60 * 1000));

  const overdue = items.filter((item) => item.is_overdue).length;
  const dueToday = items.filter((item) => item.date === today).length;
  const dueThisWeek = items.filter((item) => item.date >= today && item.date <= weekEnd).length;

  const stats = [
    { key: 'overdue', label: 'En retard', value: overdue, tone: overdue > 0 ? 'text-red-700' : 'text-slate-900', active: overdueOnly, bg: overdue > 0 ? 'border-red-200 bg-red-50/40' : '' },
    { key: 'today', label: "Aujourd'hui", value: dueToday, tone: 'text-slate-950', active: false, bg: '' },
    { key: 'week', label: 'Cette semaine', value: dueThisWeek, tone: 'text-slate-950', active: false, bg: '' },
    { key: 'all', label: 'Au total', value: items.length, tone: 'text-slate-950', active: false, bg: '' },
  ];

  return (
    <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {stats.map((stat) => (
        <button
          key={stat.key}
          type="button"
          onClick={() => onQuickFilter(stat.key)}
          className={`rounded-2xl border p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${
            stat.active ? 'border-red-300 ring-2 ring-red-100' : 'border-slate-200'
          } ${stat.bg || 'bg-white'}`}
        >
          <p className={`text-3xl font-bold tabular-nums ${stat.tone}`}>{stat.value}</p>
          <p className="mt-1 text-xs font-semibold text-slate-500">{stat.label}</p>
        </button>
      ))}
    </div>
  );
}

function PriorityPlanningStrip({ items, users }) {
  const today = formatIsoDate(new Date());
  const urgentItems = [...items]
    .filter((item) => item.is_overdue || item.date >= today)
    .sort((a, b) => {
      if (a.is_overdue !== b.is_overdue) return a.is_overdue ? -1 : 1;
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.title.localeCompare(b.title, 'fr');
    })
    .slice(0, 4);

  if (urgentItems.length === 0) {
    return (
      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
        <CheckCircle2 size={20} className="shrink-0 text-emerald-700" />
        <div>
          <p className="text-sm font-semibold text-emerald-900">Aucune urgence à afficher</p>
          <p className="text-xs text-slate-600">Les prochaines échéances sont à jour.</p>
        </div>
      </div>
    );
  }

  return (
    <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">À traiter en priorité</p>
          <p className="mt-0.5 text-xs text-slate-500">Les retards puis les prochaines échéances</p>
        </div>
        <Link to="/planning?overdue=1" className="text-xs font-semibold text-primary hover:underline">
          Voir les retards
        </Link>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        {urgentItems.map((item) => {
          const config = TYPE_CONFIG[item.type];
          const assignee = users.find((user) => user.id === (item.assignee_id || item.assigned_to));
          const Icon = config?.icon || ClipboardList;
          return (
            <Link
              key={`${item.type}-${item.id}`}
              to={item.link || '/planning'}
              className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 transition-colors hover:border-primary/40 hover:bg-slate-50"
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${config?.className || 'bg-slate-100 text-slate-700'}`}>
                <Icon size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-800">{item.title}</span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  {config?.label || item.type}{assignee ? ` · ${assignee.full_name}` : ''}
                </span>
              </span>
              <span className={`shrink-0 text-xs font-semibold ${item.is_overdue ? 'text-red-700' : 'text-slate-500'}`}>
                {item.is_overdue ? 'En retard' : item.date.slice(0, 10).split('-').reverse().join('/')}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function PlanningPagination({ total, pageSize, currentPage, pageCount, onPageChange, onPageSizeChange }) {
  const firstItem = (currentPage - 1) * pageSize + 1;
  const lastItem = Math.min(currentPage * pageSize, total);

  return (
    <nav aria-label="Pagination de la liste" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-slate-500">
        Affichage de {firstItem} à {lastItem} sur {total} éléments
      </p>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Par page
          <select
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            aria-label="Nombre d’éléments par page"
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700"
          >
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => onPageChange((page) => Math.max(1, page - 1))}
          disabled={currentPage === 1}
          aria-label="Page précédente"
          className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft size={16} />
        </button>
        <span className="min-w-16 text-center text-sm tabular-nums text-slate-600">
          {currentPage} / {pageCount}
        </span>
        <button
          type="button"
          onClick={() => onPageChange((page) => Math.min(pageCount, page + 1))}
          disabled={currentPage === pageCount}
          aria-label="Page suivante"
          className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </nav>
  );
}

function getMonthCells(year, month) {
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // lundi = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(new Date(year, month, day));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function getWeekDays(date) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return day;
  });
}

// La checklist n'était visible que comme un badge "2/5" figé sur la carte : la seule façon de
// cocher une étape était d'ouvrir "Modifier" (formulaire complet) puis d'enregistrer — pour un
// geste aussi fréquent que cocher une étape, c'est ce qui la rendait "incompréhensible" (aucune
// interaction directe visible depuis la liste). Le badge devient un bouton qui déplie le détail
// de la checklist directement sur la carte, chaque étape cochable en un clic (PATCH
// /tasks/:id { checklist } uniquement, pas besoin d'ouvrir le formulaire).
function PlanningItemCard({ item, currentUser, selected, onToggleSelect, onMarkDone, onToggleChecklistItem, onAddChecklistItem, onEdit, onDelete, onReschedule, spacious = false }) {
  const config = TYPE_CONFIG[item.type];
  const Icon = config.icon;
  const isTask = item.type === 'task';
  const editable = isTask && canEditTask(item, currentUser);
  const deletable = isTask && canDeleteTask(item, currentUser);
  const [checklistExpanded, setChecklistExpanded] = useState(false);
  const [addingChecklistItem, setAddingChecklistItem] = useState(false);
  const [newChecklistText, setNewChecklistText] = useState('');

  const priorityBorder = isTask ? PRIORITY_CONFIG[item.priority]?.border : null;
  const checklist = isTask ? item.checklist || [] : [];
  const checklistDone = checklist.filter((entry) => entry.done).length;
  const checklistTotal = checklist.length;
  const daysOverdue = item.is_overdue ? getDaysOverdue(item.date) : 0;

  function submitNewChecklistItem() {
    const text = newChecklistText.trim();
    if (!text) return;
    onAddChecklistItem(item, text);
    setNewChecklistText('');
    setAddingChecklistItem(false);
    setChecklistExpanded(true);
  }

  const content = (
    <div
      draggable={isTask && editable && !item.done && Boolean(onReschedule)}
      onDragStart={(event) => {
        if (!isTask || !editable || item.done || !onReschedule) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', item.id);
      }}
      className={`rounded-xl border bg-white shadow-sm ${isTask && editable && !item.done && onReschedule ? 'cursor-grab active:cursor-grabbing' : ''} ${item.is_overdue ? 'border-red-200' : 'border-slate-200'} ${
        priorityBorder ? `border-l-4 ${priorityBorder}` : ''
      }`}
    >
      <div className={`flex items-center gap-3 ${spacious ? 'p-4 sm:p-5' : 'p-3 sm:p-4'}`}>
      {isTask && deletable && (
        <input
          type="checkbox"
          checked={selected}
          onClick={(e) => e.stopPropagation()}
          onChange={onToggleSelect}
          className="h-4 w-4 shrink-0 rounded border-slate-300 text-primary focus:ring-primary"
        />
      )}

      {isTask && item.done ? (
        <span className="shrink-0 text-emerald-500" title="Terminée">
          <CheckCircle2 size={20} />
        </span>
      ) : isTask && editable ? (
        <button
          type="button"
          onClick={() => onMarkDone(item)}
          aria-label="Marquer comme terminée"
          className="shrink-0 text-slate-400 hover:text-emerald-600"
        >
          <Circle size={20} />
        </button>
      ) : (
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${config.className}`}>
          <Icon size={16} />
        </span>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate text-sm font-medium text-slate-900">{item.title}</p>
          {isTask && item.start_time && (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500" title="Heure et durée">
              <Clock size={12} />
              {item.start_time.slice(0, 5)}
              {item.duration_minutes ? ` · ${item.duration_minutes} min` : ''}
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-medium ${config.className}`}>
            {config.label}
          </span>
          {item.is_overdue && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-700">
              <AlertTriangle size={11} />
              En retard de {daysOverdue} jour{daysOverdue > 1 ? 's' : ''}
            </span>
          )}
          {isTask && item.done && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
              <CheckCircle2 size={11} />
              Terminée
            </span>
          )}
          {isTask && item.capa && (
            <Link
              to={`/capas/${item.capa.id}`}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-200"
            >
              CAPA {item.capa.number}
            </Link>
          )}
          {isTask && item.recurrence && item.recurrence !== 'none' && (
            <span className="inline-flex items-center text-slate-400" title={`Récurrence : ${RECURRENCE_LABELS[item.recurrence]}`}>
              <Repeat size={12} />
            </span>
          )}
          {isTask && checklistTotal > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
              <CheckSquare size={11} />
              {checklistDone}/{checklistTotal}
            </span>
          )}
          {isTask && checklistTotal > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setChecklistExpanded((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-200"
            >
              {checklistExpanded ? 'Masquer' : 'Voir checklist'}
              {checklistExpanded ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
            </button>
          )}
          {isTask && editable && !addingChecklistItem && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAddingChecklistItem(true);
                if (checklistTotal > 0) setChecklistExpanded(true);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-200"
            >
              <Plus size={11} />
              {checklistTotal === 0 ? 'Ajouter une checklist' : 'Ajouter une étape'}
            </button>
          )}
        </div>
      </div>

      {isTask && (editable || deletable || isManagerRole(currentUser?.role)) && (
        <div className="flex shrink-0 gap-1">
          {isManagerRole(currentUser?.role) && <ShareRecordPanel resourceType="task" resourceId={item.id} compact />}
          {editable && (
            <button
              type="button"
              onClick={() => onEdit(item.id)}
              aria-label="Modifier la tâche"
              className="p-1.5 text-slate-400 hover:text-primary"
            >
              <Pencil size={16} />
            </button>
          )}
          {deletable && (
            <button
              type="button"
              onClick={() => onDelete(item)}
              aria-label="Supprimer la tâche"
              className="p-1.5 text-slate-400 hover:text-red-600"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      )}
      </div>

      {isTask && checklistExpanded && checklistTotal > 0 && (
        <ul className="space-y-1.5 border-t border-slate-100 px-3 pb-3 pt-2.5 sm:px-4">
          {checklist.map((entry, index) => (
            <li key={index} className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (editable) onToggleChecklistItem(item, index);
                }}
                disabled={!editable}
                aria-label={entry.done ? 'Marquer comme à faire' : 'Marquer comme fait'}
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                  entry.done ? 'border-primary bg-primary text-white' : 'border-slate-300'
                } ${editable ? '' : 'cursor-default opacity-70'}`}
              >
                {entry.done && <Check size={10} />}
              </button>
              <span className={`text-sm ${entry.done ? 'text-slate-400 line-through' : 'text-slate-700'}`}>{entry.text}</span>
            </li>
          ))}
        </ul>
      )}

      {isTask && addingChecklistItem && (
        <div className="flex items-center gap-2 border-t border-slate-100 px-3 pb-3 pt-2.5 sm:px-4" onClick={(e) => e.stopPropagation()}>
          <input
            type="text"
            autoFocus
            value={newChecklistText}
            onChange={(e) => setNewChecklistText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitNewChecklistItem();
              if (e.key === 'Escape') {
                setAddingChecklistItem(false);
                setNewChecklistText('');
              }
            }}
            placeholder="Nouvelle étape…"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <button
            type="button"
            onClick={submitNewChecklistItem}
            disabled={!newChecklistText.trim()}
            className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          >
            Ajouter
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingChecklistItem(false);
              setNewChecklistText('');
            }}
            aria-label="Annuler"
            className="shrink-0 p-1.5 text-slate-400 hover:text-slate-600"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );

  if (item.link) {
    return <Link to={item.link} className="block">{content}</Link>;
  }
  return <div>{content}</div>;
}

// Légende des couleurs affichées sur le calendrier — seulement les types réellement présents
// ce mois-ci (jamais les 9 d'un coup, la plupart n'auraient aucune puce visible), sinon une
// puce colorée reste indéchiffrable sans deviner ou cliquer sur chaque jour.
function CalendarLegend({ types }) {
  if (types.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3">
      {types.map((type) => (
        <span key={type} className="flex items-center gap-1.5 text-xs text-slate-500">
          <span className={`h-2 w-2 rounded-full ${TYPE_CONFIG[type].dot}`} />
          {TYPE_CONFIG[type].label}
        </span>
      ))}
    </div>
  );
}

function CalendarView({ year, month, grouped, onPrevMonth, onNextMonth, onToday, onJumpToDate, selectedDate, onSelectDate }) {
  const cells = getMonthCells(year, month);
  const today = formatIsoDate(new Date());
  const monthLabel = new Date(year, month, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const monthTypesPresent = [
    ...new Set(
      cells
        .filter(Boolean)
        .flatMap((date) => grouped[formatIsoDate(date)] || [])
        .map((item) => item.type)
    ),
  ];

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={onPrevMonth}
          aria-label="Mois précédent"
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <ChevronLeft size={18} />
        </button>
        <p className="text-sm font-semibold capitalize text-slate-900">{monthLabel}</p>
        <button
          type="button"
          onClick={onNextMonth}
          aria-label="Mois suivant"
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onToday}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          Aujourd'hui
        </button>
        <div className="relative">
          <CalendarDays size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => onJumpToDate(e.target.value)}
            aria-label="Aller à une date"
            className="rounded-md border border-slate-300 py-1.5 pl-8 pr-2 text-xs text-slate-600 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
          />
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400">
        {WEEKDAY_LABELS.map((label) => (
          <div key={label}>{label}</div>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((date, index) => {
          if (!date) return <div key={`empty-${index}`} />;
          const iso = formatIsoDate(date);
          const dayItems = grouped[iso] || [];
          const visibleTypes = [...new Set(dayItems.map((item) => item.type))];
          const hasOverdue = dayItems.some((item) => item.is_overdue);
          const isSelected = selectedDate === iso;
          const isToday = iso === today;

          // Infobulle native (survol) listant les titres du jour — sans elle, une puce ou un
          // badge ne dit rien de CE qu'il y a ce jour-là avant de cliquer dessus.
          const tooltip = dayItems.map((item) => `${TYPE_CONFIG[item.type].label} — ${item.title}`).join('\n');

          return (
            <button
              type="button"
              key={iso}
              onClick={() => onSelectDate(iso)}
              title={tooltip || undefined}
              className={`flex min-h-14 flex-col items-center gap-1 rounded-lg border p-1.5 text-left text-xs transition-colors sm:min-h-28 sm:items-stretch ${
                isSelected
                  ? 'border-primary bg-primary/5'
                  : isToday
                    ? 'border-slate-300 bg-slate-50'
                    : 'border-transparent hover:bg-slate-50'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center self-center rounded-full font-medium sm:self-start ${
                  isToday ? 'bg-primary text-white' : 'text-slate-700'
                }`}
              >
                {date.getDate()}
              </span>

              {/* Mobile : colonnes trop étroites (7 par ligne) pour du texte lisible — on
                  garde les puces compactes, décodées par CalendarLegend ci-dessous. */}
              {dayItems.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-0.5 sm:hidden">
                  {dayItems.length <= 3 ? (
                    visibleTypes.slice(0, 3).map((type) => (
                      <span key={type} className={`h-1.5 w-1.5 rounded-full ${TYPE_CONFIG[type].dot}`} />
                    ))
                  ) : (
                    <span
                      className={`rounded-full px-1.5 text-[10px] font-semibold tabular-nums ${
                        hasOverdue ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {dayItems.length}
                    </span>
                  )}
                </div>
              )}

              {/* À partir de sm (colonnes plus larges) : le vrai titre de chaque élément,
                  tronqué, plutôt qu'une puce à décoder. */}
              {dayItems.length > 0 && (
                <div className="hidden min-w-0 flex-1 flex-col gap-0.5 sm:flex">
                  {dayItems.slice(0, 2).map((item) => (
                    <span
                      key={item.id}
                      className={`truncate rounded px-1 py-0.5 text-[10px] font-medium leading-tight ${TYPE_CONFIG[item.type].className}`}
                    >
                      {item.title}
                    </span>
                  ))}
                  {dayItems.length > 2 && (
                    <span className="px-1 text-[10px] font-medium text-slate-400">+{dayItems.length - 2} autre(s)</span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      <CalendarLegend types={monthTypesPresent} />
    </div>
  );
}

function WeekView({ date, grouped, onPrevWeek, onNextWeek, onToday, onCreateTask, onReschedule, ...cardProps }) {
  const days = getWeekDays(date);
  const firstDay = days[0].toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  const lastDay = days[6].toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const [dragOverDate, setDragOverDate] = useState('');

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Planning de la semaine">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onPrevWeek} aria-label="Semaine précédente" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
            <ChevronLeft size={18} />
          </button>
          <h2 className="text-sm font-semibold capitalize text-slate-900">{firstDay} – {lastDay}</h2>
          <button type="button" onClick={onNextWeek} aria-label="Semaine suivante" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
            <ChevronRight size={18} />
          </button>
          <button type="button" onClick={onToday} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
            Aujourd'hui
          </button>
        </div>
        <p className="text-xs text-slate-500">Glissez une tâche vers un autre jour pour changer son échéance.</p>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[980px] grid-cols-7 gap-2">
          {days.map((day) => {
            const iso = formatIsoDate(day);
            const dayItems = grouped[iso] || [];
            const isToday = iso === formatIsoDate(new Date());
            const isDropTarget = dragOverDate === iso;
            return (
              <div
                key={iso}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                }}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setDragOverDate(iso);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setDragOverDate('');
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragOverDate('');
                  const taskId = event.dataTransfer.getData('text/plain');
                  if (taskId) onReschedule(taskId, iso);
                }}
                className={`flex min-h-56 flex-col rounded-lg border p-2 transition-colors ${
                  isDropTarget ? 'border-primary bg-primary/5' : isToday ? 'border-primary/40 bg-slate-50' : 'border-slate-200'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-1 border-b border-slate-200 pb-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase text-slate-500">
                      {day.toLocaleDateString('fr-FR', { weekday: 'short' })}
                    </p>
                    <p className={`text-sm font-semibold ${isToday ? 'text-primary' : 'text-slate-800'}`}>
                      {day.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCreateTask(iso)}
                    aria-label={`Créer une tâche le ${day.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`}
                    title="Créer une tâche ce jour"
                    className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-primary"
                  >
                    <Plus size={16} />
                  </button>
                </div>
                <div className="flex flex-1 flex-col gap-2">
                  {dayItems.map((item) => (
                    <PlanningItemCard
                      key={`${item.type}-${item.id}`}
                      item={item}
                      {...cardProps}
                      onReschedule={onReschedule}
                    />
                  ))}
                  {dayItems.length === 0 && (
                    <button
                      type="button"
                      onClick={() => onCreateTask(iso)}
                      className="flex flex-1 items-center justify-center rounded-md border border-dashed border-slate-200 text-xs text-slate-400 hover:border-primary/40 hover:text-primary"
                    >
                      + Ajouter une tâche
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default function Planning() {
  const currentUser = useCurrentUser();
  const tenant = useTenant();
  const role = currentUser?.role;
  const canFilterByService = role === 'admin' || role === 'manager';
  const canManage = isManagerRole(role);
  const [searchParams] = useSearchParams();

  const [items, setItems] = useState([]);
  const [tasks, setTasks] = useState([]);
  const users = useUsers();
  const [employees, setEmployees] = useState([]);
  const [taskCategories, setTaskCategories] = useState([]);
  const [allServices, setAllServices] = useState([]);
  const [selectedServiceIds, setSelectedServiceIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [newTaskDate, setNewTaskDate] = useState(() => formatIsoDate(new Date()));
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [exportingDrive, setExportingDrive] = useState(false);
  const [driveSuccess, setDriveSuccess] = useState('');
  const [exportPdfError, setExportPdfError] = useState('');
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);
  const [isBulkMoveModalOpen, setIsBulkMoveModalOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState([]);
  const [overdueOnly, setOverdueOnly] = useState(() => searchParams.get('overdue') === '1');
  const [showDoneTasks, setShowDoneTasks] = useState(false);
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [searchText, setSearchText] = useState('');
  const [viewMode, setViewMode] = useState('list');
  const [groupBy, setGroupBy] = useState('date');
  const [listPage, setListPage] = useState(1);
  const [listPageSize, setListPageSize] = useState(10);
  const [expandedTypeFolders, setExpandedTypeFolders] = useState(() => new Set());
  const [calendarDate, setCalendarDate] = useState(() => new Date());
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(() => formatIsoDate(new Date()));

  function toggleTypeFilter(type) {
    setTypeFilter((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]));
  }

  function handleQuickFilter(filter) {
    setTypeFilter([]);
    setAssigneeFilter('');
    setSearchText('');
    setOverdueOnly(filter === 'overdue');
    setShowDoneTasks(false);

    if (filter === 'today') {
      setViewMode('calendar');
      setCalendarDate(new Date());
      setSelectedCalendarDate(formatIsoDate(new Date()));
    } else if (filter === 'week') {
      setViewMode('week');
    } else if (filter === 'all') {
      setViewMode('list');
    }
  }

  function openNewTask(date = formatIsoDate(new Date())) {
    setNewTaskDate(date);
    setIsNewModalOpen(true);
  }

  function toggleTypeFolder(type) {
    setExpandedTypeFolders((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }

  // /planning ne renvoie que les tâches status='todo' (voir fetchTaskItems) : une fois cochée,
  // une tâche disparaissait du Planning sans qu'aucune vue ne permette de la retrouver. On
  // reconstitue ici les tâches terminées à partir de `tasks` (GET /tasks, déjà chargé pour la
  // modale d'édition, non filtré par statut), avec le même filtrage "mes tâches uniquement"
  // qu'applique le backend pour un member sur /planning (fetchTaskItems personalUserId).
  const doneTaskItems = useMemo(() => {
    if (!showDoneTasks) return [];
    return tasks
      .filter((task) => task.status === 'done')
      .filter((task) => role !== 'member' || task.created_by === currentUser?.id || task.assigned_to === currentUser?.id)
      .map((task) => ({
        type: 'task',
        id: task.id,
        title: task.title,
        date: task.due_date,
        start_time: task.start_time,
        duration_minutes: task.duration_minutes,
        link: '/planning',
        created_by: task.created_by,
        assigned_to: task.assigned_to,
        priority: task.priority,
        checklist: task.checklist,
        recurrence: task.recurrence,
        capa: task.capa || null,
        is_overdue: false,
        done: true,
      }));
  }, [showDoneTasks, tasks, role, currentUser]);

  const filteredItems = useMemo(() => {
    const source = showDoneTasks ? [...items, ...doneTaskItems] : items;
    return source.filter((item) => {
      if (typeFilter.length > 0 && !typeFilter.includes(item.type)) return false;
      if (overdueOnly && !item.is_overdue) return false;
      // Ne s'applique qu'aux tâches (seul type portant assigned_to dans l'agrégat) — les autres
      // types d'éléments restent visibles, ce filtre ne les concerne pas (bug corrigé : il les
      // masquait tous dès que ce filtre était actif).
      if (assigneeFilter && item.type === 'task' && item.assigned_to !== assigneeFilter) return false;
      if (searchText.trim() && !item.title.toLowerCase().includes(searchText.trim().toLowerCase())) return false;
      return true;
    });
  }, [items, doneTaskItems, showDoneTasks, typeFilter, overdueOnly, assigneeFilter, searchText]);

  useEffect(() => {
    setListPage(1);
  }, [filteredItems, groupBy, listPageSize]);

  function toggleSelectTask(id) {
    setSelectedTaskIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function handleBulkMoved() {
    setIsBulkMoveModalOpen(false);
    setSelectedTaskIds([]);
    loadPlanning(selectedServiceIds);
  }

  async function handleBulkDeleteTasks() {
    if (
      !window.confirm(`Supprimer définitivement ${selectedTaskIds.length} tâche(s) sélectionnée(s) ? Cette action est irréversible.`)
    ) {
      return;
    }
    try {
      await api.delete('/tasks/bulk', { data: { ids: selectedTaskIds } });
      setSelectedTaskIds([]);
      await loadPlanning(selectedServiceIds);
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de supprimer ces tâches.');
    }
  }

  async function loadPlanning(serviceIds) {
    setError('');
    try {
      const [planningRes, tasksRes] = await Promise.all([
        api.get('/planning', { params: serviceIds.length > 0 ? { service_id: serviceIds } : {} }),
        api.get('/tasks'),
      ]);
      setItems(planningRes.data.items);
      setTasks(tasksRes.data);
    } catch {
      setError('Impossible de charger le planning.');
    }
  }

  useEffect(() => {
    if (!role) return;

    let cancelled = false;

    async function init() {
      setLoading(true);

      try {
        const [employeesRes, categoriesRes] = await Promise.all([
          api.get('/employees'),
          api.get('/module-categories', { params: { resource_type: 'task' } }),
        ]);
        if (!cancelled) {
          setEmployees(employeesRes.data.filter((employee) => employee.is_active));
          setTaskCategories(categoriesRes.data);
        }
      } catch {
        // Non bloquant : le formulaire de tâche fonctionne sans assigné/catégorie si ces listes échouent.
      }

      if (role !== 'member') {
        try {
          const { data } = await api.get('/services');
          if (!cancelled) setAllServices(data.filter((service) => service.is_active));
        } catch {
          // Idem : sélecteur de service vide si indisponible, non bloquant.
        }
      }

      let initialSelected = [];
      if (role === 'manager') {
        try {
          const { data } = await api.get('/services/my-services');
          if (!cancelled) initialSelected = data.map((service) => service.id);
        } catch {
          // Pas de présélection si l'appel échoue.
        }
      }

      if (cancelled) return;
      setSelectedServiceIds(initialSelected);
      await loadPlanning([]);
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
      loadPlanning(next);
      return next;
    });
  }

  // Optimiste : la tâche disparaît de la liste au clic, sans attendre l'aller-retour réseau —
  // avant, le clic ne se traduisait à l'écran qu'après un rechargement complet (planning +
  // tâches), ce qui donnait une impression de décalage entre le geste et son effet visible.
  // En cas d'échec, on recharge pour resynchroniser avec le serveur. Pour une tâche récurrente,
  // le backend recrée aussitôt la prochaine occurrence (voir isClosingRecurring dans
  // routes/tasks.js) — invisible pour l'optimiste ci-dessus, qui ne connaît que la tâche
  // clôturée. On recharge donc aussi en arrière-plan après un succès, sans bloquer le clic
  // perçu (déjà résolu par la mise à jour optimiste), pour faire apparaître cette nouvelle
  // occurrence sans attendre un rafraîchissement manuel de la page.
  async function handleMarkDone(item) {
    setItems((prev) => prev.filter((entry) => !(entry.id === item.id && entry.type === 'task')));
    setTasks((prev) => prev.map((task) => (task.id === item.id ? { ...task, status: 'done' } : task)));
    try {
      await api.patch(`/tasks/${item.id}`, { status: 'done' });
      if (item.recurrence && item.recurrence !== 'none') await loadPlanning(selectedServiceIds);
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de marquer cette tâche comme terminée.');
      await loadPlanning(selectedServiceIds);
    }
  }

  async function handleRescheduleTask(taskId, nextDate) {
    const task = items.find((item) => item.type === 'task' && item.id === taskId);
    if (!task || !canEditTask(task, currentUser) || task.date === nextDate) return;

    setItems((prev) =>
      prev.map((item) =>
        item.type === 'task' && item.id === taskId
          ? { ...item, date: nextDate, is_overdue: nextDate < formatIsoDate(new Date()) }
          : item
      )
    );
    setTasks((prev) => prev.map((item) => (item.id === taskId ? { ...item, due_date: nextDate } : item)));
    try {
      await api.patch(`/tasks/${taskId}`, { due_date: nextDate });
    } catch (err) {
      setError(err.response?.data?.error || "Impossible de déplacer l'échéance de cette tâche.");
      await loadPlanning(selectedServiceIds);
    }
  }

  // Coche/décoche une étape ou en ajoute une nouvelle directement depuis la carte (voir
  // PlanningItemCard) — un simple PATCH ne portant que sur checklist, jamais besoin d'ouvrir le
  // formulaire complet pour ces gestes fréquents. Optimiste comme handleMarkDone : la carte
  // reflète le changement immédiatement plutôt qu'après un rechargement complet du planning,
  // ce qui donnait une impression de décalage entre le clic et l'effet visible.
  async function handleUpdateChecklist(item, updatedChecklist) {
    setItems((prev) => prev.map((entry) => (entry.id === item.id && entry.type === 'task' ? { ...entry, checklist: updatedChecklist } : entry)));
    setTasks((prev) => prev.map((task) => (task.id === item.id ? { ...task, checklist: updatedChecklist } : task)));
    try {
      await api.patch(`/tasks/${item.id}`, { checklist: updatedChecklist });
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de mettre à jour la checklist.');
      await loadPlanning(selectedServiceIds);
    }
  }

  function handleToggleChecklistItem(item, index) {
    const updatedChecklist = (item.checklist || []).map((entry, i) => (i === index ? { ...entry, done: !entry.done } : entry));
    return handleUpdateChecklist(item, updatedChecklist);
  }

  function handleAddChecklistItem(item, text) {
    return handleUpdateChecklist(item, [...(item.checklist || []), { text, done: false }]);
  }

  async function handleDeleteTask(item) {
    if (!window.confirm(`Supprimer définitivement la tâche "${item.title}" ?`)) return;

    try {
      await api.delete(`/tasks/${item.id}`);
      await loadPlanning(selectedServiceIds);
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de supprimer cette tâche.');
    }
  }

  async function handleTaskSaved() {
    setIsNewModalOpen(false);
    setEditingTaskId(null);
    await loadPlanning(selectedServiceIds);
  }

  const editingTask = editingTaskId ? tasks.find((task) => task.id === editingTaskId) : null;

  const grouped = filteredItems.reduce((acc, item) => {
    (acc[item.date] ||= []).push(item);
    return acc;
  }, {});
  const dates = Object.keys(grouped).sort();

  // Regroupement par type : chaque groupe suit l'ordre des filtres et ses éléments sont triés par échéance.
  const groupedByType = Object.keys(TYPE_CONFIG)
    .map((type) => {
      const typeItems = filteredItems.filter((item) => item.type === type);
      // Sous-groupé par date à l'intérieur de chaque dossier — un dossier "par type" sans les
      // dates ne dit plus QUAND chaque élément est prévu, seulement quoi.
      const byDate = typeItems.reduce((acc, item) => {
        (acc[item.date] ||= []).push(item);
        return acc;
      }, {});
      return { type, items: typeItems, dates: Object.keys(byDate).sort(), byDate };
    })
    .filter((group) => group.items.length > 0);
  const listItems = groupBy === 'type'
    ? groupedByType.flatMap((group) => group.dates.flatMap((date) => group.byDate[date]))
    : dates.flatMap((date) => grouped[date]);
  const listPageCount = Math.max(1, Math.ceil(listItems.length / listPageSize));
  const currentListPage = Math.min(listPage, listPageCount);
  const pageItems = listItems.slice((currentListPage - 1) * listPageSize, currentListPage * listPageSize);
  const visibleListItemKeys = new Set(pageItems.map((item) => `${item.type}-${item.id}`));
  const shouldShowListPagination = listItems.length > 10;
  const calendarMonthKey = `${calendarDate.getFullYear()}-${String(calendarDate.getMonth() + 1).padStart(2, '0')}`;
  const calendarMonthItemCount = filteredItems.filter((item) => item.date.startsWith(calendarMonthKey)).length;
  const itemsOutsideCalendarMonth = filteredItems.length - calendarMonthItemCount;

  // Décrit les filtres réellement actifs pour le sous-titre de l'export — un auditeur qui reçoit
  // ce document doit savoir sur quel périmètre il porte sans avoir à redemander.
  function describeActiveFilters() {
    const parts = [];
    if (selectedServiceIds.length > 0) {
      const names = allServices.filter((s) => selectedServiceIds.includes(s.id)).map((s) => s.name);
      if (names.length > 0) parts.push(`Services : ${names.join(', ')}`);
    }
    if (typeFilter.length > 0) parts.push(`Types : ${typeFilter.map((t) => TYPE_CONFIG[t].label).join(', ')}`);
    if (overdueOnly) parts.push('En retard uniquement');
    if (assigneeFilter) {
      const user = users.find((u) => u.id === assigneeFilter);
      parts.push(`Assigné : ${user?.full_name || assigneeFilter}`);
    }
    if (searchText.trim()) parts.push(`Recherche : "${searchText.trim()}"`);
    return parts;
  }

  // Partagé par l'export PDF, Excel et Word — mêmes colonnes/lignes, seul le format de
  // sortie change (voir exportToPdf/exportToXlsx/exportToWord, pdfExport.js).
  function buildTablePayload(scopeIds) {
    const source = scopeIds ? filteredItems.filter((item) => scopeIds.includes(item.id)) : filteredItems;
    const columns = [
      { key: 'date', label: 'Date', width: 0.11 },
      { key: 'type', label: 'Type', width: 0.13 },
      { key: 'title', label: 'Titre', width: 0.24 },
      { key: 'time', label: 'Horaire', width: 0.12 },
      { key: 'overdue', label: 'En retard', width: 0.1 },
      { key: 'checklist', label: 'Checklist', width: 0.22 },
      { key: 'link', label: 'Lien', width: 0.08 },
    ];
    const rows = source.map((item) => ({
      date: item.date,
      type: TYPE_CONFIG[item.type].label,
      title: item.title,
      time: item.start_time ? `${item.start_time.slice(0, 5)} (${item.duration_minutes || 60} min)` : '',
      overdue: item.is_overdue ? 'Oui' : 'Non',
      // Une tâche seulement (checklist n'existe pas sur les autres types d'élément du
      // planning) — chaque étape préfixée ☑/☐ pour que l'état coché reste visible même dans
      // un tableur/document sans mise en forme conditionnelle.
      checklist: (item.checklist || []).map((entry) => `${entry.done ? '☑' : '☐'} ${entry.text}`).join(' | '),
      link: item.link || '',
    }));
    const countLabel = `${source.length} élément${source.length > 1 ? 's' : ''}`;
    return { columns, rows, subtitle: [countLabel, ...describeActiveFilters()].join(' · ') };
  }

  async function handleExportPdf(scopeIds) {
    setExportingPdf(true);
    setExportPdfError('');
    try {
      const { columns, rows, subtitle } = buildTablePayload(scopeIds);
      await exportToPdf(`planning-${new Date().toISOString().slice(0, 10)}.pdf`, 'Planning', columns, rows, {
        subtitle,
        generatedBy: currentUser?.full_name,
      });
    } catch {
      setExportPdfError('Impossible de générer le PDF.');
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportXlsx(scopeIds) {
    setExportingXlsx(true);
    setExportPdfError('');
    try {
      const { columns, rows, subtitle } = buildTablePayload(scopeIds);
      await exportToXlsx(`planning-${new Date().toISOString().slice(0, 10)}.xlsx`, 'Planning', columns, rows, {
        subtitle,
        generatedBy: currentUser?.full_name,
      });
    } catch {
      setExportPdfError('Impossible de générer le fichier Excel.');
    } finally {
      setExportingXlsx(false);
    }
  }

  async function handleExportWord(scopeIds) {
    setExportingWord(true);
    setExportPdfError('');
    try {
      const { columns, rows, subtitle } = buildTablePayload(scopeIds);
      await exportToWord(`planning-${new Date().toISOString().slice(0, 10)}.docx`, 'Planning', columns, rows, {
        subtitle,
        generatedBy: currentUser?.full_name,
      });
    } catch {
      setExportPdfError('Impossible de générer le document Word.');
    } finally {
      setExportingWord(false);
    }
  }

  async function handleExportDrive(scopeIds) {
    setExportingDrive(true);
    setExportPdfError('');
    setDriveSuccess('');
    try {
      const { columns, rows, subtitle } = buildTablePayload(scopeIds);
      await exportToDrive('PLANNING', 'Planning', columns, rows, { subtitle, generatedBy: currentUser?.full_name });
      setDriveSuccess('Enregistré sur le Drive partagé.');
    } catch (err) {
      setExportPdfError(err.response?.data?.error || "Impossible d'enregistrer sur le Drive.");
    } finally {
      setExportingDrive(false);
    }
  }

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Organisation</p>
          <h1 className="mt-1 text-xl font-semibold text-slate-950 sm:text-2xl">Planning</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <ExportMenu
            disabled={filteredItems.length === 0}
            onExportPdf={() => handleExportPdf()}
            exportingPdf={exportingPdf}
            onExportXlsx={() => handleExportXlsx()}
            exportingXlsx={exportingXlsx}
            onExportWord={() => handleExportWord()}
            exportingWord={exportingWord}
            onExportDrive={tenant?.storage_provider === 'google_drive' ? () => handleExportDrive() : undefined}
            exportingDrive={exportingDrive}
          />
          <button
            type="button"
            onClick={() => openNewTask()}
            className="flex flex-1 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700 sm:flex-none"
          >
            <Plus size={18} />
            Nouvelle tâche
          </button>
        </div>
      </div>
      <PageGuide id="planning" />

      {error && (
        <p className="mt-4 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          <AlertTriangle size={16} />
          {error}
        </p>
      )}
      {exportPdfError && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{exportPdfError}</p>
      )}
      {driveSuccess && (
        <p className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{driveSuccess}</p>
      )}

      {!loading && (
        <>
          <PlanningSummary items={items} overdueOnly={overdueOnly} onQuickFilter={handleQuickFilter} />
          <PriorityPlanningStrip items={items} users={users} />
        </>
      )}
      {!loading && <CalendarFeedPanel />}

      {/* Un seul panneau de filtres (recherche, service, type, retard, assigné) plutôt que deux
          cartes empilées répétant chacune un en-tête "Filtre" — sous-sections labellisées pour
          garder la même information sans la redondance visuelle. */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Filter size={16} />
          Filtres
        </div>

        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Rechercher un titre..."
            className="w-full rounded-md border border-slate-300 py-2.5 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
          />
        </div>

        {canFilterByService && (
          <div className="mt-4">
            {allServices.length === 0 ? (
              <div>
                <p className="mb-1.5 text-sm font-medium text-slate-700">Service</p>
                <p className="text-sm text-slate-500">Aucun service configuré.</p>
              </div>
            ) : (
              <details className="group relative w-fit max-w-full">
                <p className="mb-1.5 text-sm font-medium text-slate-700">Service</p>
                <summary className="flex max-w-full cursor-pointer list-none items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <span className="truncate">
                    {selectedServiceIds.length === 0
                      ? role === 'manager'
                        ? 'Mes services par défaut'
                        : 'Tous les services'
                      : selectedServiceIds.length === 1
                        ? allServices.find((service) => service.id === selectedServiceIds[0])?.name || '1 service'
                        : `${selectedServiceIds.length} services sélectionnés`}
                  </span>
                  <ChevronDown size={16} className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
                </summary>
                <div className="absolute left-0 z-20 mt-2 max-h-72 w-72 max-w-[calc(100vw-3rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                  <div className="border-b border-slate-100 px-3 pb-2 pt-1">
                    <h3 className="text-sm font-semibold text-slate-800">Filtrer par service</h3>
                    <p className="mt-0.5 text-xs text-slate-500">Sélectionnez un ou plusieurs services.</p>
                  </div>
                  {selectedServiceIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedServiceIds([]);
                        loadPlanning([]);
                      }}
                      className="mb-1 w-full rounded-md px-3 py-2 text-left text-sm font-medium text-primary hover:bg-slate-50"
                    >
                      {role === 'manager' ? 'Mes services par défaut' : 'Tous les services'}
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

        <div className="mt-4">
          <details className="group relative w-fit max-w-full">
            <p className="mb-1.5 text-sm font-medium text-slate-700">Type</p>
            <summary className="flex max-w-full cursor-pointer list-none items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <span className="truncate">
                {typeFilter.length + Number(overdueOnly) + Number(showDoneTasks) === 0
                  ? 'Tous les types'
                  : `${typeFilter.length + Number(overdueOnly) + Number(showDoneTasks)} filtre${typeFilter.length + Number(overdueOnly) + Number(showDoneTasks) > 1 ? 's' : ''} sélectionné${typeFilter.length + Number(overdueOnly) + Number(showDoneTasks) > 1 ? 's' : ''}`}
              </span>
              <ChevronDown size={16} className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
            </summary>
            <div className="absolute left-0 z-20 mt-2 max-h-80 w-80 max-w-[calc(100vw-3rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
              <div className="border-b border-slate-100 px-3 pb-2 pt-1">
                <h3 className="text-sm font-semibold text-slate-800">Filtrer par type</h3>
                <p className="mt-0.5 text-xs text-slate-500">Choisissez les types d’éléments à afficher.</p>
              </div>
              <div className="space-y-1 pt-1">
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={overdueOnly}
                    onChange={() => setOverdueOnly((prev) => !prev)}
                    className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <span>En retard uniquement</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={showDoneTasks}
                    onChange={() => setShowDoneTasks((prev) => !prev)}
                    className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <span>Tâches terminées</span>
                </label>
                <div className="my-1 border-t border-slate-100" />
                {Object.entries(TYPE_CONFIG).map(([type, config]) => (
                  <label
                    key={type}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={typeFilter.includes(type)}
                      onChange={() => toggleTypeFilter(type)}
                      className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                    />
                    <span>{config.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </details>
        </div>

        {users.length > 0 && (
          <div className="mt-4">
            <label className="mb-1 block text-sm font-medium text-slate-700">Assigné (tâches)</label>
            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="w-full max-w-xs rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
            >
              <option value="">Tous</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.full_name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {filteredItems.length} élément{filteredItems.length > 1 ? 's' : ''}
          {filteredItems.length !== items.length + doneTaskItems.length && ` sur ${items.length + doneTaskItems.length}`}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md border px-4 py-2 text-sm font-medium transition-colors sm:flex-none ${
              viewMode === 'list' ? 'border-primary bg-primary/5 text-primary' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <List size={16} />
            Liste
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md border px-4 py-2 text-sm font-medium transition-colors sm:flex-none ${
              viewMode === 'calendar' ? 'border-primary bg-primary/5 text-primary' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Calendar size={16} />
            Calendrier
          </button>
          <button
            type="button"
            onClick={() => setViewMode('week')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md border px-4 py-2 text-sm font-medium transition-colors sm:flex-none ${
              viewMode === 'week' ? 'border-primary bg-primary/5 text-primary' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <CalendarDays size={16} />
            Semaine
          </button>
        </div>
      </div>

      {viewMode === 'list' && (
        <div className="mt-2 flex items-center gap-2 text-sm text-slate-500">
          Grouper :
          <button
            type="button"
            onClick={() => setGroupBy('date')}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              groupBy === 'date' ? 'border-primary bg-primary/5 text-primary' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Par date
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('type')}
            className={`flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              groupBy === 'type' ? 'border-primary bg-primary/5 text-primary' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Folder size={12} />
            Par type
          </button>
        </div>
      )}

      {/* Sélectionnable dès qu'au moins une tâche est supprimable par l'utilisateur courant —
          un manager voit toutes les tâches, un member uniquement celles qu'il a créées (même
          règle que canDeleteTask/DELETE /tasks/bulk côté backend, qui autorise déjà un member à
          supprimer ses propres tâches en masse sans que le frontend ne l'exposait jusqu'ici). */}
      <SelectAllToggle
        ids={filteredItems.filter((item) => item.type === 'task' && canDeleteTask(item, currentUser)).map((item) => item.id)}
        selectedIds={selectedTaskIds}
        onChange={setSelectedTaskIds}
      />

      <BulkSelectionBar
        count={selectedTaskIds.length}
        onMove={canManage ? () => setIsBulkMoveModalOpen(true) : undefined}
        onExportPdf={() => handleExportPdf(selectedTaskIds)}
        exportingPdf={exportingPdf}
        onExportXlsx={() => handleExportXlsx(selectedTaskIds)}
        exportingXlsx={exportingXlsx}
        onExportWord={() => handleExportWord(selectedTaskIds)}
        exportingWord={exportingWord}
        onExportDrive={tenant?.storage_provider === 'google_drive' ? () => handleExportDrive(selectedTaskIds) : undefined}
        exportingDrive={exportingDrive}
        onDelete={handleBulkDeleteTasks}
        onClear={() => setSelectedTaskIds([])}
      />

      {viewMode === 'list' && !loading && shouldShowListPagination && (
        <div className="mt-5">
          <PlanningPagination
            total={listItems.length}
            pageSize={listPageSize}
            currentPage={currentListPage}
            pageCount={listPageCount}
            onPageChange={setListPage}
            onPageSizeChange={setListPageSize}
          />
        </div>
      )}

      {loading ? (
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((key) => (
            <div key={key} className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : viewMode === 'calendar' ? (
        <>
          <CalendarView
            year={calendarDate.getFullYear()}
            month={calendarDate.getMonth()}
            grouped={grouped}
            onPrevMonth={() => setCalendarDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
            onNextMonth={() => setCalendarDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
            onToday={() => {
              const now = new Date();
              setCalendarDate(now);
              setSelectedCalendarDate(formatIsoDate(now));
            }}
            onJumpToDate={(dateStr) => {
              if (!dateStr) return;
              const [y, m, d] = dateStr.split('-').map(Number);
              setCalendarDate(new Date(y, m - 1, d));
              setSelectedCalendarDate(dateStr);
            }}
            selectedDate={selectedCalendarDate}
            onSelectDate={setSelectedCalendarDate}
          />
          {calendarMonthItemCount === 0 && itemsOutsideCalendarMonth > 0 && (
            <div role="status" className="mt-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-slate-800">Aucune échéance filtrée dans ce mois</p>
                <p className="mt-1 text-sm text-slate-600">
                  {itemsOutsideCalendarMonth} élément{itemsOutsideCalendarMonth > 1 ? 's' : ''} se trouve{itemsOutsideCalendarMonth > 1 ? 'nt' : ''} en dehors du mois affiché.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setViewMode('list');
                  setGroupBy('date');
                }}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <List size={16} />
                Voir les éléments dans la liste
              </button>
            </div>
          )}
          <div className="mt-4">
            <h2 className="mb-2 text-sm font-semibold text-slate-500">{formatDateHeading(selectedCalendarDate)}</h2>
            {(grouped[selectedCalendarDate] || []).length === 0 ? (
              <p className="text-sm text-slate-500">Rien ce jour-là.</p>
            ) : (
              <div className="space-y-2">
                {grouped[selectedCalendarDate].map((item) => (
                  <PlanningItemCard
                    key={`${item.type}-${item.id}`}
                    item={item}
                    currentUser={currentUser}
                    selected={selectedTaskIds.includes(item.id)}
                    onToggleSelect={() => toggleSelectTask(item.id)}
                    onMarkDone={handleMarkDone}
                    onToggleChecklistItem={handleToggleChecklistItem}
                    onAddChecklistItem={handleAddChecklistItem}
                    onEdit={setEditingTaskId}
                    onDelete={handleDeleteTask}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      ) : viewMode === 'week' ? (
        <WeekView
          date={calendarDate}
          grouped={grouped}
          onPrevWeek={() => setCalendarDate((day) => new Date(day.getFullYear(), day.getMonth(), day.getDate() - 7))}
          onNextWeek={() => setCalendarDate((day) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + 7))}
          onToday={() => setCalendarDate(new Date())}
          onCreateTask={(date) => openNewTask(date)}
          onReschedule={handleRescheduleTask}
          currentUser={currentUser}
          selected={false}
          onToggleSelect={() => {}}
          onMarkDone={handleMarkDone}
          onToggleChecklistItem={handleToggleChecklistItem}
          onAddChecklistItem={handleAddChecklistItem}
          onEdit={setEditingTaskId}
          onDelete={handleDeleteTask}
        />
      ) : filteredItems.length === 0 ? (
        <p className="mt-6 text-sm text-slate-500">Rien à venir pour l'instant.</p>
      ) : groupBy === 'type' ? (
        <div className="mt-6 space-y-3">
          {groupedByType.filter(({ items: typeItems }) => typeItems.some((item) => visibleListItemKeys.has(`${item.type}-${item.id}`))).map(({ type, items: typeItems, dates: typeDates, byDate }) => {
            const config = TYPE_CONFIG[type];
            const FolderIcon = config.icon;
            const collapsed = !expandedTypeFolders.has(type);
            const visibleDates = typeDates.filter((date) => byDate[date].some((item) => visibleListItemKeys.has(`${item.type}-${item.id}`)));
            return (
              <div key={type} className="rounded-xl border border-slate-200 bg-white shadow-sm">
                <button
                  type="button"
                  onClick={() => toggleTypeFolder(type)}
                  className="flex w-full items-center justify-between gap-3 p-3 sm:p-4"
                >
                  <span className="flex items-center gap-2.5">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${config.className}`}>
                      <FolderIcon size={16} />
                    </span>
                    <span className="text-sm font-semibold text-slate-900">{config.label}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                      {typeItems.length}
                    </span>
                  </span>
                  {collapsed ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronUp size={16} className="text-slate-400" />}
                </button>
                {!collapsed && (
                  <div className="space-y-4 border-t border-slate-100 p-3 sm:p-4">
                    {visibleDates.map((date) => (
                      <div key={date}>
                        <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                          {formatDateHeading(date)}
                        </h3>
                        <div className="space-y-3">
                          {byDate[date].filter((item) => visibleListItemKeys.has(`${item.type}-${item.id}`)).map((item) => (
                            <PlanningItemCard
                              key={`${item.type}-${item.id}`}
                              item={item}
                              currentUser={currentUser}
                              spacious
                                        selected={selectedTaskIds.includes(item.id)}
                              onToggleSelect={() => toggleSelectTask(item.id)}
                              onMarkDone={handleMarkDone}
                              onToggleChecklistItem={handleToggleChecklistItem}
                    onAddChecklistItem={handleAddChecklistItem}
                              onEdit={setEditingTaskId}
                              onDelete={handleDeleteTask}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {dates.filter((date) => grouped[date].some((item) => visibleListItemKeys.has(`${item.type}-${item.id}`))).map((date) => (
            <div key={date}>
              <h2 className="mb-2 text-sm font-semibold text-slate-500">{formatDateHeading(date)}</h2>
              <div className="space-y-3">
                {grouped[date].filter((item) => visibleListItemKeys.has(`${item.type}-${item.id}`)).map((item) => (
                  <PlanningItemCard
                    key={`${item.type}-${item.id}`}
                    item={item}
                    currentUser={currentUser}
                    spacious
                    selected={selectedTaskIds.includes(item.id)}
                    onToggleSelect={() => toggleSelectTask(item.id)}
                    onMarkDone={handleMarkDone}
                    onToggleChecklistItem={handleToggleChecklistItem}
                    onAddChecklistItem={handleAddChecklistItem}
                    onEdit={setEditingTaskId}
                    onDelete={handleDeleteTask}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {viewMode === 'list' && !loading && shouldShowListPagination && (
        <div className="mt-5">
          <PlanningPagination
            total={listItems.length}
            pageSize={listPageSize}
            currentPage={currentListPage}
            pageCount={listPageCount}
            onPageChange={setListPage}
            onPageSizeChange={setListPageSize}
          />
        </div>
      )}

      {isNewModalOpen && (
        <TaskFormModal
          initialDueDate={newTaskDate}
          timezone={tenant?.timezone}
          users={users}
          employees={employees}
          categories={taskCategories}
          onClose={() => setIsNewModalOpen(false)}
          onSaved={handleTaskSaved}
        />
      )}

      {editingTask && (
        <TaskFormModal
          task={editingTask}
          timezone={tenant?.timezone}
          users={users}
          employees={employees}
          categories={taskCategories}
          onClose={() => setEditingTaskId(null)}
          onSaved={handleTaskSaved}
        />
      )}

      {isBulkMoveModalOpen && (
        <BulkMoveCategoryModal
          resourceType="task"
          endpoint="/tasks/bulk-category"
          categories={taskCategories}
          selectedIds={selectedTaskIds}
          onClose={() => setIsBulkMoveModalOpen(false)}
          onMoved={handleBulkMoved}
        />
      )}
    </div>
  );
}
