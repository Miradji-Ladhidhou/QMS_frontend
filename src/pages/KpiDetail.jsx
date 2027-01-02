import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { useCurrentUser } from '../lib/useCurrentUser.js';
import { useUsers } from '../lib/useUsers.js';
import { isManagerRole } from '../lib/roles.js';
import { resolveSeriesSettings } from '../lib/kpiSeriesSettings.js';
import {
  BulkRecordModal,
  CopyKpiModal,
  CreateCapaFromKpiModal,
  formatDate,
  fromInputPeriodValue,
  ImportWizardModal,
  KpiCard,
  KpiFormModal,
  ManualSeriesManagerModal,
  MoveKpiModal,
  RecordModal,
  RecordProofModal,
  SeriesManagerModal,
  toInputPeriodValue,
} from './Kpis.jsx';

// Saisie rapide inline : même payload que RecordModal (POST /kpis/:id/records) mais sans
// modale — le formulaire vit directement sur la page dédiée, pour enregistrer un relevé en
// trois champs. Un conflit 409 (valeur déjà présente pour la période) propose d'ouvrir la
// valeur existante en édition via la modale classique.
function QuickRecordForm({ kpi, onSaved, onEditExisting }) {
  const inputType = kpi.frequency === 'monthly' ? 'month' : 'date';
  const seriesOptions = (kpi.calculation_configs || []).filter((c) => c.calc_type === 'manual');
  const [periodDate, setPeriodDate] = useState(
    toInputPeriodValue(new Date().toISOString().slice(0, 10), kpi.frequency)
  );
  const [value, setValue] = useState('');
  const [comment, setComment] = useState('');
  const [configId, setConfigId] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [entryMode, setEntryMode] = useState('direct');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const valueInputRef = useRef(null);
  const allConfigs = kpi.calculation_configs || [];
  const valueUnit =
    configId && allConfigs.length > 1
      ? resolveSeriesSettings(kpi, allConfigs.find((config) => config.id === configId)).unit
      : kpi.unit || '';
  const normalizedUnit = valueUnit
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const rangeUnit = ['heure', 'heures', 'minute', 'minutes', 'jour', 'jours'].includes(normalizedUnit)
    ? normalizedUnit.replace(/s$/, '')
    : null;
  const rangeDiffMilliseconds =
    rangeStart && rangeEnd ? new Date(rangeEnd).getTime() - new Date(rangeStart).getTime() : null;
  const rangeValue =
    rangeDiffMilliseconds === null
      ? null
      : rangeUnit === 'minute'
        ? rangeDiffMilliseconds / (1000 * 60)
        : rangeUnit === 'jour'
          ? rangeDiffMilliseconds / (1000 * 60 * 60 * 24)
          : rangeDiffMilliseconds / (1000 * 60 * 60);

  useEffect(() => {
    if (entryMode === 'range' && rangeValue !== null && rangeValue >= 0) {
      setValue(rangeValue.toFixed(2));
    }
  }, [entryMode, rangeValue]);

  useEffect(() => {
    if (!rangeUnit) setEntryMode('direct');
  }, [rangeUnit]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setConflict(false);
    setSuccess('');
    if (entryMode === 'range' && (rangeValue === null || rangeValue < 0)) {
      setError(rangeValue === null ? 'Choisissez un début et une fin pour calculer la durée.' : 'La fin doit être après le début.');
      return;
    }
    setSubmitting(true);
    let response;
    try {
      response = await api.post(`/kpis/${kpi.id}/records`, {
        period_date: fromInputPeriodValue(periodDate, kpi.frequency),
        value: Number(value),
        comment: comment || null,
        config_id: configId || undefined,
      });
    } catch (err) {
      if (err.response?.status === 409) {
        setError('Une valeur existe déjà pour cette période et cette série.');
        setConflict(true);
      } else {
        setError(err.response?.data?.error || "Impossible d'enregistrer cette valeur.");
      }
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    setValue('');
    setComment('');
    setRangeStart('');
    setRangeEnd('');
    setSuccess(`Valeur du ${formatDate(response.data.period_date)} enregistrée.`);
    valueInputRef.current?.focus();
    onSaved(response.data);
  }

  function handleEditExisting() {
    const targetPeriod = fromInputPeriodValue(periodDate, kpi.frequency);
    const existing = kpi.records.find(
      (r) => r.period_date === targetPeriod && (r.config_id || '') === (configId || '')
    );
    if (existing) onEditExisting(existing);
  }

  return (
    <section
      aria-labelledby="quick-record-title"
      className="rounded-lg border border-primary/30 bg-primary/5 p-4"
    >
      <h2 id="quick-record-title" className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
        <Plus size={15} aria-hidden="true" />
        Saisie rapide
      </h2>
      <p className="mt-0.5 text-xs text-slate-500">Enregistrez un relevé sans quitter la page.</p>

      {error && (
        <div role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          <p>{error}</p>
          {conflict && (
            <button
              type="button"
              onClick={handleEditExisting}
              className="mt-1 font-medium text-red-700 underline hover:text-red-800"
            >
              Modifier la valeur existante pour cette période
            </button>
          )}
        </div>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {success}
      </p>
      {success && (
        <p className="mt-3 flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          <Check size={15} aria-hidden="true" />
          {success}
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        {seriesOptions.length > 0 && (
          <div>
            <label htmlFor="quick-record-series" className="mb-1 block text-sm font-medium text-slate-700">
              Série
            </label>
            <select
              id="quick-record-series"
              required
              value={configId}
              onChange={(e) => setConfigId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">Choisir une série</option>
              {seriesOptions.map((series) => (
                <option key={series.id} value={series.id}>
                  {series.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="quick-record-period" className="mb-1 block text-sm font-medium text-slate-700">
            Période
          </label>
          <input
            id="quick-record-period"
            type={inputType}
            required
            value={periodDate}
            onChange={(e) => setPeriodDate(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label htmlFor="quick-record-value" className="block text-sm font-medium text-slate-700">
              Valeur {valueUnit ? <span className="font-normal text-slate-500">({valueUnit})</span> : null}
            </label>
            {rangeUnit && (
              <div className="flex overflow-hidden rounded-md border border-slate-300 text-xs">
                <button
                  type="button"
                  onClick={() => setEntryMode('direct')}
                  className={`px-2 py-1 font-medium transition-colors ${
                    entryMode === 'direct' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Directe
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('range')}
                  className={`px-2 py-1 font-medium transition-colors ${
                    entryMode === 'range' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Plage
                </button>
              </div>
            )}
          </div>
          {rangeUnit && entryMode === 'range' ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="quick-record-range-start" className="mb-1 block text-xs text-slate-500">Début</label>
                  <input
                    id="quick-record-range-start"
                    type="datetime-local"
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label htmlFor="quick-record-range-end" className="mb-1 block text-xs text-slate-500">Fin</label>
                  <input
                    id="quick-record-range-end"
                    type="datetime-local"
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
              <p className={`text-xs ${rangeValue !== null && rangeValue < 0 ? 'text-red-600' : 'text-slate-500'}`}>
                {rangeValue === null
                  ? 'Choisissez un début et une fin pour calculer la durée.'
                  : rangeValue < 0
                    ? 'La fin doit être après le début.'
                    : `Durée calculée : ${rangeValue.toFixed(2)} ${valueUnit}`}
              </p>
            </div>
          ) : (
            <input
              id="quick-record-value"
              ref={valueInputRef}
              type="number"
              step="any"
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={kpi.target !== null && kpi.target !== undefined ? `Objectif : ${kpi.target}` : ''}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
            />
          )}
        </div>
        <div>
          <label htmlFor="quick-record-comment" className="mb-1 block text-sm font-medium text-slate-700">
            Commentaire <span className="font-normal text-slate-400">(optionnel)</span>
          </label>
          <input
            id="quick-record-comment"
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-primary py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
        >
          {submitting ? 'Enregistrement…' : 'Enregistrer la valeur'}
        </button>
      </form>
    </section>
  );
}

// Page dédiée d'un KPI (/kpis/:id), plein écran : graphique déployé, historique visible,
// saisie rapide en colonne latérale. La liste (/kpis) ne montre que des lignes compactes.
export default function KpiDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const currentUser = useCurrentUser();
  const canManage = isManagerRole(currentUser?.role);
  const users = useUsers();

  const [kpi, setKpi] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [categories, setCategories] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [recomputing, setRecomputing] = useState(false);
  const [recordModal, setRecordModal] = useState(null); // { record } — record null = création
  const [bulkRecordOpen, setBulkRecordOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [manualSeriesOpen, setManualSeriesOpen] = useState(false);
  const [proofModal, setProofModal] = useState(null); // le record dont on montre la preuve
  const [capaOpen, setCapaOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  // Bump à chaque mutation de relevé : RecordHistoryTable charge ses données côté serveur et
  // doit être resynchronisé (il est toujours ouvert sur cette page).
  const [historyVersion, setHistoryVersion] = useState(0);

  const backLink = kpi?.folder_id ? `/kpis?folder=${kpi.folder_id}` : '/kpis';
  const isManualKpi = kpi && kpi.calculation_type !== 'import' && kpi.calculation_type !== 'module';

  async function loadKpi() {
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const { data } = await api.get(`/kpis/${id}`);
      setKpi(data);
    } catch (err) {
      if (err.response?.status === 404) {
        setNotFound(true);
      } else {
        setError('Impossible de charger ce KPI.');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadKpi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    api
      .get('/module-categories', { params: { resource_type: 'kpi' } })
      .then(({ data }) => setCategories(data))
      .catch(() => {});
  }, []);

  // Un import ou une config de calcul peuvent changer à la fois les records ET
  // calculation_config — un refetch complet est plus simple et plus sûr qu'une fusion locale.
  async function refreshKpi() {
    try {
      const { data } = await api.get(`/kpis/${id}`);
      setKpi(data);
      setHistoryVersion((v) => v + 1);
    } catch {
      // best effort — la page garde son état précédent si le refetch échoue
    }
  }

  async function handleRecompute() {
    setRecomputing(true);
    setError('');
    try {
      await api.post(`/kpis/${id}/recompute`);
      await refreshKpi();
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de recalculer ce KPI.');
    } finally {
      setRecomputing(false);
    }
  }

  function applyRecordSaved(record, isEditing) {
    setKpi((prev) => ({
      ...prev,
      records: isEditing
        ? prev.records.map((r) => (r.id === record.id ? record : r))
        : [...prev.records, record],
    }));
    setHistoryVersion((v) => v + 1);
  }

  async function handleDeleteRecord(kpiArg, record) {
    if (!window.confirm(`Supprimer la valeur du ${formatDate(record.period_date)} ?`)) return;
    try {
      await api.delete(`/kpis/${id}/records/${record.id}`);
      setKpi((prev) => ({ ...prev, records: prev.records.filter((r) => r.id !== record.id) }));
      setHistoryVersion((v) => v + 1);
    } catch {
      setError('Impossible de supprimer cette valeur.');
    }
  }

  function handleSaved(data) {
    // PATCH ne renvoie pas les records : on fusionne pour ne pas les perdre.
    setKpi((prev) => ({ ...prev, ...data }));
    setFormOpen(false);
  }

  async function handleDelete() {
    if (
      !window.confirm(
        `Supprimer le KPI "${kpi.name}" ? Cette action supprimera aussi toutes les valeurs enregistrées.`
      )
    ) {
      return;
    }
    try {
      await api.delete(`/kpis/${id}`);
      navigate(backLink, { replace: true });
    } catch {
      setError('Impossible de supprimer ce KPI.');
    }
  }

  if (loading) {
    return (
      <div aria-busy="true" aria-label="Chargement du KPI">
        <div className="h-9 w-40 animate-pulse rounded-md bg-slate-200" />
        <div className="mt-4 h-96 animate-pulse rounded-lg border border-slate-200 bg-white" />
      </div>
    );
  }

  if (notFound || (!kpi && !loading)) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 py-16 text-center">
        <p className="text-base font-medium text-slate-700">KPI introuvable</p>
        <p className="mt-1 text-sm text-slate-500">Il a peut-être été supprimé ou déplacé.</p>
        <Link
          to="/kpis"
          className="mt-5 flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Retour aux KPIs
        </Link>
      </div>
    );
  }

  return (
    <div>
      <nav aria-label="Fil d'Ariane">
        <Link
          to={backLink}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-md text-sm font-medium text-slate-600 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <ArrowLeft size={17} aria-hidden="true" />
          Retour aux KPIs
        </Link>
      </nav>
      <h1 className="mt-1 break-words text-lg font-semibold text-slate-900 sm:text-xl">{kpi.name}</h1>

      {error && (
        <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start">
        {isManualKpi && (
          <aside className="lg:sticky lg:top-4 lg:order-2 lg:w-80 lg:shrink-0" aria-label="Saisie rapide">
            <QuickRecordForm
              kpi={kpi}
              onSaved={(record) => applyRecordSaved(record, false)}
              onEditExisting={(record) => setRecordModal({ record })}
            />
          </aside>
        )}
        <div className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white p-4 shadow-sm lg:order-1">
          <KpiCard
            kpi={kpi}
            fullPage
            canManage={canManage}
            isMenuOpen={menuOpen}
            onToggleMenu={() => setMenuOpen((prev) => !prev)}
            onEdit={() => setFormOpen(true)}
            onCopy={() => setCopyOpen(true)}
            onDelete={handleDelete}
            onMove={() => setMoveOpen(true)}
            onOpenRecordModal={(kpiArg, record) => setRecordModal({ record: record || null })}
            onOpenBulkRecordModal={() => setBulkRecordOpen(true)}
            onDeleteRecord={handleDeleteRecord}
            onOpenImportModal={() => setImportOpen(true)}
            onOpenConfigModal={() => setConfigOpen(true)}
            onOpenManualSeriesModal={() => setManualSeriesOpen(true)}
            onViewProof={(kpiArg, record) => setProofModal(record)}
            onOpenCapaModal={() => setCapaOpen(true)}
            onRecompute={handleRecompute}
            recomputing={recomputing}
            historyRefreshKey={historyVersion}
          />
        </div>
      </div>

      {recordModal && (
        <RecordModal
          kpi={kpi}
          record={recordModal.record}
          onClose={() => setRecordModal(null)}
          onSaved={(data, isEditing) => {
            applyRecordSaved(data, isEditing);
            setRecordModal(null);
          }}
        />
      )}

      {bulkRecordOpen && (
        <BulkRecordModal
          kpi={kpi}
          onClose={() => setBulkRecordOpen(false)}
          onSaved={() => {
            setBulkRecordOpen(false);
            refreshKpi();
          }}
        />
      )}

      {formOpen && (
        <KpiFormModal
          kpi={kpi}
          folderId={kpi.folder_id || null}
          categories={categories}
          users={users}
          onClose={() => setFormOpen(false)}
          onSaved={handleSaved}
        />
      )}

      {capaOpen && (
        <CreateCapaFromKpiModal
          kpi={kpi}
          onClose={() => setCapaOpen(false)}
          onCreated={(capa) => {
            setKpi((prev) => ({ ...prev, linked_capa: capa }));
            setCapaOpen(false);
          }}
        />
      )}

      {importOpen && (
        <ImportWizardModal
          kpi={kpi}
          canManage={canManage}
          onClose={() => setImportOpen(false)}
          onImported={refreshKpi}
        />
      )}

      {configOpen && (
        <SeriesManagerModal kpi={kpi} canManage={canManage} onClose={() => setConfigOpen(false)} onSaved={refreshKpi} />
      )}

      {manualSeriesOpen && (
        <ManualSeriesManagerModal
          kpi={kpi}
          canManage={canManage}
          onClose={() => setManualSeriesOpen(false)}
          onSaved={refreshKpi}
        />
      )}

      {moveOpen && (
        <MoveKpiModal
          kpi={kpi}
          onClose={() => setMoveOpen(false)}
          onMoved={(updated) => {
            setKpi((prev) => ({ ...prev, ...updated }));
            setMoveOpen(false);
          }}
        />
      )}

      {copyOpen && (
        <CopyKpiModal
          kpi={kpi}
          onClose={() => setCopyOpen(false)}
          onCopied={(created) => {
            setCopyOpen(false);
            navigate(`/kpis/${created.id}`);
          }}
        />
      )}

      {proofModal && <RecordProofModal kpi={kpi} record={proofModal} onClose={() => setProofModal(null)} />}
    </div>
  );
}
