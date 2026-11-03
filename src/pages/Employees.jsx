import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  Ban,
  BriefcaseBusiness,
  CheckCircle2,
  Folder,
  FolderCog,
  FolderInput,
  FolderPlus,
  GraduationCap,
  Mail,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { ROLE_LABELS, ASSIGNABLE_ROLES } from '../lib/roles.js';
import { useCurrentUser } from '../lib/useCurrentUser.js';
import { useTenant } from '../lib/useTenant.js';
import { useSort } from '../lib/useSort.js';
import { useFolderNavigation } from '../lib/useFolderNavigation.js';
import { exportToPdf, exportToXlsx, exportToWord, exportToDrive } from '../lib/pdfExport.js';
import FolderTile from '../components/FolderTile.jsx';
import FolderBreadcrumb from '../components/FolderBreadcrumb.jsx';
import JobTitleField from '../components/JobTitleField.jsx';
import FolderPickerModal from '../components/FolderPickerModal.jsx';
import NewFolderModal from '../components/NewFolderModal.jsx';
import SortSelect from '../components/SortSelect.jsx';
import ManageCategoriesModal from '../components/ManageCategoriesModal.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import PageGuide from '../components/PageGuide.jsx';
import ShareRecordPanel from '../components/ShareRecordPanel.jsx';

const CATEGORIES_BASE_URL = '/module-categories';
const EMPLOYEE_RESOURCE_TYPE = 'employee';

const EMPLOYEE_SORT_OPTIONS = [
  { key: 'full_name', label: 'nom' },
  { key: 'is_active', label: 'statut' },
];

// Pas de notion de visibilité personnelle sur ce module (page réservée aux admins) : un simple
// bouton "Dossier" ouvrant FolderPickerModal, sans le bascule "Tout le monde"/"Uniquement moi"
// de CategoryVisibilityField.
function EmployeeModal({ employee, onClose, onSaved }) {
  const isNew = !employee;
  const [fullName, setFullName] = useState(employee?.full_name || '');
  const [email, setEmail] = useState(employee?.email || '');
  const [jobTitle, setJobTitle] = useState(employee?.job_title || '');
  const [categoryId, setCategoryId] = useState(employee?.category_id || '');
  const [categoryName, setCategoryName] = useState(employee?.category?.name || '');
  const [isActive, setIsActive] = useState(employee?.is_active ?? true);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSaving(true);

    // onSaved() volontairement hors du try : voir Kpis.jsx pour l'incident de référence — un
    // bug dans le callback du parent ne doit jamais se faire passer pour un échec de l'appel API.
    let response;
    try {
      response = isNew
        ? await api.post('/employees', {
            full_name: fullName,
            email: email || undefined,
            job_title: jobTitle || undefined,
            category_id: categoryId || undefined,
          })
        : await api.patch(`/employees/${employee.id}`, {
            full_name: fullName,
            email: email || null,
            job_title: jobTitle || null,
            category_id: categoryId || null,
            is_active: isActive,
          });
    } catch (err) {
      setError(err.response?.data?.error || "Impossible d'enregistrer cette entrée.");
      setSaving(false);
      return;
    }
    setSaving(false);
    onSaved(response.data);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full rounded-t-xl bg-white p-5 sm:max-w-md sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{isNew ? 'Nouvelle personne' : 'Modifier'}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {error && (
          <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Nom complet</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Email (optionnel)</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <JobTitleField value={jobTitle} onChange={setJobTitle} />

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Dossier</label>
            <button
              type="button"
              onClick={() => setIsPickerOpen(true)}
              className="flex w-full items-center gap-2 rounded-md border border-slate-300 px-3 py-2.5 text-left text-base text-slate-700 hover:bg-slate-50"
            >
              <Folder size={16} className="shrink-0 text-primary" />
              <span className="min-w-0 truncate">{categoryName || 'Aucun dossier'}</span>
            </button>
            {isPickerOpen && (
              <FolderPickerModal
                baseUrl={CATEGORIES_BASE_URL}
                resourceType={EMPLOYEE_RESOURCE_TYPE}
                initialFolderId={categoryId || null}
                subtitle="Dossier de rattachement"
                onClose={() => setIsPickerOpen(false)}
                onSelect={(folderId, folderName) => {
                  setCategoryId(folderId || '');
                  setCategoryName(folderName || '');
                  setIsPickerOpen(false);
                }}
              />
            )}
          </div>

          {!isNew && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
              />
              Personne active
            </label>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
          >
            {saving ? 'Enregistrement...' : isNew ? 'Créer' : 'Enregistrer'}
          </button>
        </form>
      </div>
    </div>
  );
}

// Conversion "personnel sans compte" → compte utilisateur invité par email. Le backend
// re-rattache toutes les données (formations, accidents, tâches) au nouveau compte avant de
// supprimer l'entrée personnel : l'historique est intégralement conservé.
function ConvertEmployeeModal({ employee, onClose, onConverted }) {
  const [email, setEmail] = useState(employee.email || '');
  const [role, setRole] = useState('member');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSaving(true);

    let response;
    try {
      response = await api.post(`/employees/${employee.id}/convert`, { email, role });
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de convertir cette personne en compte utilisateur.');
      setSaving(false);
      return;
    }
    setSaving(false);
    onConverted(employee, response.data);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full rounded-t-xl bg-white p-5 sm:max-w-md sm:rounded-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Créer un compte</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        <p className="mb-4 text-sm text-slate-600">
          <strong>{employee.full_name}</strong> recevra une invitation par email pour activer son compte.
          Ses formations, accidents et tâches déjà enregistrés seront automatiquement transférés — rien n'est perdu.
        </p>

        {error && (
          <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Email d'invitation</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Rôle du compte</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            >
              {ASSIGNABLE_ROLES.map((value) => (
                <option key={value} value={value}>
                  {ROLE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
          >
            {saving ? 'Conversion...' : "Envoyer l'invitation et transférer les données"}
          </button>
        </form>
      </div>
    </div>
  );
}

function EmployeeCard({ employee, canShare, togglingId, deletingId, onToggleActive, onEdit, onDelete, onMove, onConvert }) {
  return (
    <div
      className={`flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${
        employee.is_active ? '' : 'opacity-60'
      }`}
    >
      <div className="flex flex-col gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-words font-medium text-slate-900">{employee.full_name}</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                employee.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {employee.is_active ? <CheckCircle2 size={12} /> : <Ban size={12} />}
              {employee.is_active ? 'Actif' : 'Inactif'}
            </span>
          </div>
          {employee.job_title && (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-600">
              <BriefcaseBusiness size={14} className="shrink-0 text-slate-400" />
              <span>{employee.job_title}</span>
            </p>
          )}
          {employee.email && (
            <p className="mt-1 flex items-center gap-1.5 break-all text-sm text-slate-500">
              <Mail size={14} className="shrink-0 text-slate-400" />
              <span>{employee.email}</span>
            </p>
          )}
          {employee.training_exempt && (
            <p
              className="mt-2 inline-flex max-w-full items-start gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800"
              title={employee.training_exempt_reason || 'Cette personne est dispensée de formation.'}
            >
              <GraduationCap size={14} className="mt-px shrink-0" />
              <span className="truncate">
                Dispensé de formation
                {employee.training_exempt_reason ? ` — ${employee.training_exempt_reason}` : ''}
              </span>
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canShare && <ShareRecordPanel resourceType="employee" resourceId={employee.id} compact />}
          <button
            type="button"
            onClick={() => onToggleActive(employee)}
            disabled={togglingId === employee.id}
            className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-60 ${
              employee.is_active
                ? 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                : 'bg-primary text-white hover:bg-primary-700'
            }`}
          >
            <Ban size={14} />
            {employee.is_active ? 'Désactiver' : 'Réactiver'}
          </button>
          <button
            type="button"
            onClick={() => onEdit(employee)}
            aria-label={`Modifier ${employee.full_name}`}
            title={`Modifier ${employee.full_name}`}
            className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Pencil size={16} />
          </button>
          <button
            type="button"
            onClick={() => onDelete(employee)}
            disabled={deletingId === employee.id}
            aria-label={`Supprimer ${employee.full_name}`}
            title={`Supprimer ${employee.full_name}`}
            className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-60"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onConvert(employee)}
          className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <UserPlus size={12} />
          Créer un compte
        </button>
        <button
          type="button"
          onClick={() => onMove(employee)}
          className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <FolderInput size={12} />
          Déplacer
        </button>
      </div>
    </div>
  );
}

export default function Employees() {
  const currentUser = useCurrentUser();
  const tenant = useTenant();
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [exportingDrive, setExportingDrive] = useState(false);
  const [driveSuccess, setDriveSuccess] = useState('');
  const [exportError, setExportError] = useState('');
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false);
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [movingEmployee, setMovingEmployee] = useState(null);
  const [convertingEmployee, setConvertingEmployee] = useState(null);
  const [convertSuccess, setConvertSuccess] = useState('');
  const {
    currentFolderId,
    navigateToFolder,
    breadcrumb,
    folders,
    foldersLoading,
    reloadFolders,
  } = useFolderNavigation({ baseUrl: CATEGORIES_BASE_URL, resourceType: EMPLOYEE_RESOURCE_TYPE });
  const { sorted: sortedEmployees, sortKey, direction, setSortKey, toggleSort } = useSort(
    employees,
    (employee, key) => employee[key],
    'full_name',
    'asc'
  );

  async function loadEmployees() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/employees');
      setEmployees(data);
    } catch {
      setError('Impossible de charger le personnel.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      loadEmployees();
    }
  }, [currentUser?.role]);

  if (currentUser && currentUser.role !== 'admin') {
    return <Navigate to="/" replace />;
  }

  async function handleMoveEmployee(folderId) {
    const employee = movingEmployee;
    setMovingEmployee(null);
    try {
      const { data } = await api.patch(`/employees/${employee.id}`, { category_id: folderId || null });
      setEmployees((prev) => prev.map((e) => (e.id === employee.id ? data : e)));
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de changer le dossier de cette personne.');
    }
  }

  function handleCreated(employee) {
    setEmployees((prev) => [...prev, employee].sort((a, b) => a.full_name.localeCompare(b.full_name)));
    setIsCreating(false);
  }

  function handleUpdated(updated) {
    setEmployees((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    setEditing(null);
  }

  function handleConverted(employee, result) {
    setConvertingEmployee(null);
    setEmployees((prev) => prev.filter((e) => e.id !== employee.id));
    setConvertSuccess(
      `${employee.full_name} a maintenant un compte : invitation envoyée à ${result.email}. Formations et données transférées.`
    );
  }

  async function handleToggleActive(employee) {
    setTogglingId(employee.id);
    setError('');
    try {
      const { data } = await api.patch(`/employees/${employee.id}`, { is_active: !employee.is_active });
      setEmployees((prev) => prev.map((e) => (e.id === employee.id ? data : e)));
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de mettre à jour cette entrée.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete(employee) {
    if (!window.confirm(`Supprimer définitivement "${employee.full_name}" du personnel suivi ?`)) return;

    setDeletingId(employee.id);
    setError('');
    try {
      await api.delete(`/employees/${employee.id}`);
      setEmployees((prev) => prev.filter((e) => e.id !== employee.id));
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de supprimer cette entrée.');
    } finally {
      setDeletingId(null);
    }
  }

  // sortedEmployees reste la liste COMPLÈTE (déjà triée) : naviguer dans un dossier ne fait que
  // choisir, côté affichage, quel sous-ensemble montrer — filtrage client de la liste déjà
  // chargée, même principe que Risks.jsx/Suppliers.jsx. "Sans dossier" (racine) = category_id
  // null.
  const currentFolderEmployees = useMemo(
    () => sortedEmployees.filter((employee) => (employee.category_id || null) === currentFolderId),
    [sortedEmployees, currentFolderId]
  );

  // Mêmes cinq formats qu'ailleurs (Trainings.jsx, Complaints.jsx...) — entièrement générés
  // côté client depuis employees déjà chargé, aucune route backend dédiée. Pas de sélection en
  // masse sur cette page (contrairement à la plupart des listes) : export uniquement sur
  // l'ensemble du personnel, pas de scopeIds.
  function buildExportColumns({ forPdf } = {}) {
    return [
      { key: 'full_name', label: 'Nom complet', width: forPdf ? 0.28 : undefined },
      { key: 'job_title', label: 'Poste', width: forPdf ? 0.24 : undefined },
      { key: 'email', label: 'Email', width: forPdf ? 0.26 : undefined },
      { key: 'status', label: 'Statut', width: forPdf ? 0.1 : undefined },
      { key: 'training_exempt', label: 'Dispensé de formation', width: forPdf ? 0.12 : undefined },
      { key: 'training_exempt_reason', label: 'Motif de dispense', width: forPdf ? 0.14 : undefined },
      { key: 'category', label: 'Dossier', width: forPdf ? 0.1 : undefined },
    ];
  }

  function buildExportRows(source) {
    return source.map((employee) => ({
      full_name: employee.full_name,
      job_title: employee.job_title || '',
      email: employee.email || '',
      status: employee.is_active ? 'Actif' : 'Inactif',
      training_exempt: employee.training_exempt ? 'Oui' : 'Non',
      training_exempt_reason: employee.training_exempt_reason || '',
      category: employee.category?.name || '',
    }));
  }

  function exportSubtitle(source) {
    return `${source.length} personne${source.length > 1 ? 's' : ''}`;
  }

  async function handleExportPdf() {
    setExportingPdf(true);
    setExportError('');
    try {
      await exportToPdf('personnel-' + new Date().toISOString().slice(0, 10) + '.pdf', 'Personnel', buildExportColumns({ forPdf: true }), buildExportRows(employees), {
        subtitle: exportSubtitle(employees),
        generatedBy: currentUser?.full_name,
      });
    } catch {
      setExportError('Impossible de générer le PDF.');
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportXlsx() {
    setExportingXlsx(true);
    setExportError('');
    try {
      await exportToXlsx(`personnel-${new Date().toISOString().slice(0, 10)}.xlsx`, 'Personnel', buildExportColumns(), buildExportRows(employees), {
        subtitle: exportSubtitle(employees),
        generatedBy: currentUser?.full_name,
      });
    } catch {
      setExportError("Impossible de générer le fichier Excel.");
    } finally {
      setExportingXlsx(false);
    }
  }

  async function handleExportWord() {
    setExportingWord(true);
    setExportError('');
    try {
      await exportToWord(`personnel-${new Date().toISOString().slice(0, 10)}.docx`, 'Personnel', buildExportColumns(), buildExportRows(employees), {
        subtitle: exportSubtitle(employees),
        generatedBy: currentUser?.full_name,
      });
    } catch {
      setExportError('Impossible de générer le document Word.');
    } finally {
      setExportingWord(false);
    }
  }

  async function handleExportDrive() {
    setExportingDrive(true);
    setExportError('');
    setDriveSuccess('');
    try {
      await exportToDrive('PERSONNEL', 'Personnel', buildExportColumns({ forPdf: true }), buildExportRows(employees), {
        subtitle: exportSubtitle(employees),
        generatedBy: currentUser?.full_name,
      });
      setDriveSuccess('Enregistré sur le Drive partagé.');
    } catch (err) {
      setExportError(err.response?.data?.error || "Impossible d'enregistrer sur le Drive.");
    } finally {
      setExportingDrive(false);
    }
  }

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">Personnel</h1>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <ExportMenu
            disabled={employees.length === 0}
            onExportPdf={handleExportPdf}
            exportingPdf={exportingPdf}
            onExportXlsx={handleExportXlsx}
            exportingXlsx={exportingXlsx}
            onExportWord={handleExportWord}
            exportingWord={exportingWord}
            onExportDrive={tenant?.storage_provider === 'google_drive' ? handleExportDrive : undefined}
            exportingDrive={exportingDrive}
          />
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700"
          >
            <Plus size={18} />
            Nouvelle personne
          </button>
        </div>
      </div>
      <PageGuide id="employees" />

      {error && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
      )}
      {exportError && <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{exportError}</p>}
      {driveSuccess && (
        <p className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{driveSuccess}</p>
      )}
      {convertSuccess && (
        <p className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{convertSuccess}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <FolderBreadcrumb breadcrumb={breadcrumb} onNavigate={navigateToFolder} rootLabel="Tout le personnel" />
        {employees.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsManageCategoriesOpen(true)}
              className="flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              <FolderCog size={16} />
              Gérer les dossiers
            </button>
            <SortSelect
              options={EMPLOYEE_SORT_OPTIONS}
              sortKey={sortKey}
              direction={direction}
              onChangeKey={setSortKey}
              onToggleDirection={() => toggleSort(sortKey)}
            />
          </div>
        )}
      </div>

      {loading || foldersLoading ? (
        <div className="mt-4 space-y-2">
          {[0, 1, 2].map((key) => (
            <div key={key} className="h-14 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        <>
          {(folders.length > 0 || currentUser?.role === 'admin') && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
              {folders.map((folder) => (
                <FolderTile key={folder.id} folder={folder} canManage={false} onOpen={() => navigateToFolder(folder.id)} />
              ))}
              <button
                type="button"
                onClick={() => setIsNewFolderOpen(true)}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-4 text-slate-500 transition-colors hover:border-primary/40 hover:text-primary"
              >
                <FolderPlus size={26} />
                <span className="text-sm font-medium">Nouveau dossier</span>
              </button>
            </div>
          )}

          {employees.length === 0 ? (
            <p className="mt-6 text-sm text-slate-500">Aucune personne enregistrée pour l'instant.</p>
          ) : currentFolderEmployees.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              {currentFolderId ? 'Aucune personne directement dans ce dossier.' : 'Aucune personne sans dossier.'}
            </p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {currentFolderEmployees.map((employee) => (
                <EmployeeCard
                  key={employee.id}
                  employee={employee}
                  canShare={currentUser?.role === 'admin'}
                  togglingId={togglingId}
                  deletingId={deletingId}
                  onToggleActive={handleToggleActive}
                  onEdit={setEditing}
                  onDelete={handleDelete}
                  onMove={setMovingEmployee}
                  onConvert={setConvertingEmployee}
                />
              ))}
            </div>
          )}
        </>
      )}

      {isCreating && <EmployeeModal onClose={() => setIsCreating(false)} onSaved={handleCreated} />}
      {editing && <EmployeeModal employee={editing} onClose={() => setEditing(null)} onSaved={handleUpdated} />}
      {convertingEmployee && (
        <ConvertEmployeeModal
          employee={convertingEmployee}
          onClose={() => setConvertingEmployee(null)}
          onConverted={handleConverted}
        />
      )}

      {isManageCategoriesOpen && (
        <ManageCategoriesModal
          baseUrl={CATEGORIES_BASE_URL}
          resourceType={EMPLOYEE_RESOURCE_TYPE}
          isAdmin
          onClose={() => setIsManageCategoriesOpen(false)}
          onChanged={reloadFolders}
        />
      )}

      {isNewFolderOpen && (
        <NewFolderModal
          baseUrl={CATEGORIES_BASE_URL}
          resourceType={EMPLOYEE_RESOURCE_TYPE}
          parentId={currentFolderId}
          onClose={() => setIsNewFolderOpen(false)}
          onCreated={() => {
            setIsNewFolderOpen(false);
            reloadFolders();
          }}
        />
      )}

      {movingEmployee && (
        <FolderPickerModal
          baseUrl={CATEGORIES_BASE_URL}
          resourceType={EMPLOYEE_RESOURCE_TYPE}
          initialFolderId={movingEmployee.category_id || null}
          title="Déplacer"
          subtitle={movingEmployee.full_name}
          confirmLabel="Déplacer ici"
          onClose={() => setMovingEmployee(null)}
          onSelect={handleMoveEmployee}
        />
      )}
    </div>
  );
}
