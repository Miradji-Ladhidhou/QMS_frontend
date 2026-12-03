import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSmartBack } from '../lib/useSmartBack.js';
import { AlertTriangle, ArrowLeft, ClipboardCheck, ClipboardList, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useUsers } from '../lib/useUsers.js';
import { openBlankTab } from '../lib/openInNewTab.js';
import { getWordDownload } from '../lib/pdfExport.js';
import { describeDue, formatInterval } from '../lib/haccpMonitoring.js';
import {
  getHaccpWorkflow,
  HACCP_METHOD_PRINCIPLES,
  HACCP_METHOD_STEPS,
  HACCP_METHOD_STATUS_LABELS,
  HACCP_WORKFLOW_STAGES,
} from '../lib/haccpWorkflow.js';
import { applyCcpSuggestion, ccpSuggestionGuidance, nextCcpNumber } from '../lib/haccpCcpSuggestion.js';
import { isManagerRole } from '../lib/roles.js';
import { useCurrentUser } from '../lib/useCurrentUser.js';
import { CAPA_PRIORITY_LABELS } from '../lib/capaStatus.js';
import { PLAN_STATUS_LABELS, HAZARD_TYPE_LABELS, CONTROL_TYPE_LABELS, CCP_APPROVAL_LABELS, CCP_VALIDATION_FIELDS, canPrepareCcp, isDocumentedControlDecision, ccpValidationIssues, isOperationalCcp } from '../lib/haccpStatus.js';
import { RISK_LEVEL_LABELS, RISK_LEVEL_STYLES, riskLevel } from '../lib/riskStatus.js';
import { resolvePersonalCategoryId } from '../lib/personalCategory.js';
import PlanStatusBadge from '../components/PlanStatusBadge.jsx';
import AiCapaSuggestion from '../components/AiCapaSuggestion.jsx';
import AiHazardSuggestion from '../components/AiHazardSuggestion.jsx';
import AiCcpSignificanceSuggestion from '../components/AiCcpSignificanceSuggestion.jsx';
import AiCcpDefinitionSuggestion from '../components/AiCcpDefinitionSuggestion.jsx';
import AiHaccpSurveillanceSuggestion from '../components/AiHaccpSurveillanceSuggestion.jsx';
import AutoTextarea from '../components/AutoTextarea.jsx';
import CategoryVisibilityField from '../components/CategoryVisibilityField.jsx';
import PageGuide from '../components/PageGuide.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import DriveEvidencePanel from '../components/DriveEvidencePanel.jsx';
import { useEvidenceExportSelection } from '../lib/useEvidenceExportSelection.js';
import CcpLimitsFields from '../components/haccp/CcpLimitsFields.jsx';
import CcpMonitoringChart from '../components/haccp/CcpMonitoringChart.jsx';
import CcpStatusChip from '../components/haccp/CcpStatusChip.jsx';
import HaccpLinksCard from '../components/haccp/HaccpLinksCard.jsx';
import HaccpReviewCard from '../components/haccp/HaccpReviewCard.jsx';
import ReadingForm from '../components/haccp/ReadingForm.jsx';
import HaccpDossierCard from '../components/haccp/HaccpDossierCard.jsx';
import CcpApprovalCard from '../components/haccp/CcpApprovalCard.jsx';
import HaccpMethodologyDetails from '../components/haccp/HaccpMethodologyDetails.jsx';
import HaccpAiAssistant from '../components/haccp/HaccpAiAssistant.jsx';
import ShareRecordPanel from '../components/ShareRecordPanel.jsx';

const FIELD_CLASS =
  'w-full rounded-md border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary';

function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('fr-FR');
}

function addDaysToToday(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function getStageForMethodStep(stepNumber) {
  if ([4, 6, 7].includes(stepNumber)) return 'analysis';
  if ([8, 9, 10, 11].includes(stepNumber)) return 'ccps';
  return 'dossier';
}

function HazardScoreBadge({ score }) {
  if (score === null || score === undefined) {
    return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-400">—</span>;
  }
  const level = riskLevel(score);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${RISK_LEVEL_STYLES[level]}`}>
      {score} · {RISK_LEVEL_LABELS[level]}
    </span>
  );
}

function ModalShell({ title, onClose, children, wide, busy = false }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`max-h-[90vh] w-full overflow-y-auto overflow-x-hidden rounded-t-xl bg-white p-5 sm:rounded-xl sm:p-6 ${
          wide ? 'sm:max-w-lg' : 'sm:max-w-md'
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Fermer" className="-m-2 p-2.5 text-slate-500 hover:text-slate-700 disabled:opacity-50">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function EditPlanModal({ plan, services, onClose, onUpdated }) {
  const [form, setForm] = useState({
    title: plan.title,
    product_description: plan.product_description || '',
    scope: plan.scope || '',
    team: plan.team || '',
    service_id: plan.service_id || '',
    status: plan.status,
    review_date: plan.review_date || '',
    category_id: plan.category_id || '',
    category_name: plan.category?.name || '',
  });
  const [isPrivate, setIsPrivate] = useState(Boolean(plan.is_private_to_me));
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    let categoryId = form.category_id;
    if (isPrivate) {
      try {
        categoryId = await resolvePersonalCategoryId('haccp_plan');
      } catch {
        setError('Impossible de préparer la visibilité personnelle.');
        setSubmitting(false);
        return;
      }
    }

    const { category_name, ...formForApi } = form;
    let response;
    try {
      response = await api.patch(`/haccp/plans/${plan.id}`, { ...formForApi, category_id: categoryId });
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de modifier ce plan.');
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    onUpdated(response.data);
  }

  return (
    <ModalShell title="Modifier le plan HACCP" onClose={onClose} wide>
      {error && <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Titre</label>
          <input type="text" required value={form.title} onChange={(e) => updateField('title', e.target.value)} className={FIELD_CLASS} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Produit concerné</label>
          <AutoTextarea rows={2} value={form.product_description} onChange={(e) => updateField('product_description', e.target.value)} className={FIELD_CLASS} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Périmètre</label>
          <AutoTextarea rows={2} value={form.scope} onChange={(e) => updateField('scope', e.target.value)} className={FIELD_CLASS} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Équipe HACCP</label>
          <input type="text" value={form.team} onChange={(e) => updateField('team', e.target.value)} className={FIELD_CLASS} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Service concerné</label>
            <select value={form.service_id} onChange={(e) => updateField('service_id', e.target.value)} className={FIELD_CLASS}>
              <option value="">Aucun</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Statut</label>
            <select value={form.status} onChange={(e) => updateField('status', e.target.value)} className={FIELD_CLASS}>
              {Object.entries(PLAN_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Prochaine revue du plan</label>
          <input type="date" value={form.review_date} onChange={(e) => updateField('review_date', e.target.value)} className={FIELD_CLASS} />
          <p className="mt-1 text-xs text-slate-400">Fixée à +12 mois à l'activation ; « Marquer revu » la met à jour.</p>
        </div>
        <CategoryVisibilityField
          baseUrl="/module-categories"
          resourceType="haccp_plan"
          categoryName={form.category_name}
          categoryId={form.category_id}
          onCategoryIdChange={(value) => updateField('category_id', value)}
          onCategoryNameChange={(value) => updateField('category_name', value)}
          isPrivate={isPrivate}
          onIsPrivateChange={setIsPrivate}
        />
        <button type="submit" disabled={submitting} className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60">
          {submitting ? 'Enregistrement...' : 'Enregistrer'}
        </button>
      </form>
    </ModalShell>
  );
}

function StepFormModal({ planId, step, onClose, onSaved }) {
  const [name, setName] = useState(step?.name || '');
  const [description, setDescription] = useState(step?.description || '');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    let response;
    try {
      if (step) {
        response = await api.patch(`/haccp/steps/${step.id}`, { name, description: description || undefined });
      } else {
        response = await api.post(`/haccp/plans/${planId}/steps`, { name, description: description || undefined });
      }
    } catch (err) {
      setError(err.response?.data?.error || "Impossible d'enregistrer cette étape.");
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    onSaved(response.data);
  }

  return (
    <ModalShell title={step ? "Modifier l'étape" : 'Nouvelle étape du procédé'} onClose={onClose}>
      {error && <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Nom de l'étape</label>
          <input type="text" required placeholder="Ex : Pasteurisation" value={name} onChange={(e) => setName(e.target.value)} className={FIELD_CLASS} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Description</label>
          <AutoTextarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={FIELD_CLASS} />
        </div>
        <button type="submit" disabled={submitting} className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60">
          {submitting ? 'Enregistrement...' : 'Enregistrer'}
        </button>
      </form>
    </ModalShell>
  );
}

function HazardFormModal({ stepId, stepName, hazard, suggestion, laterSteps, preparingCcp, ccpSuggestion, initialCcpDraft, users, suggestedNumber, onClose, onProgress, onSaved }) {
  const [form, setForm] = useState({
    hazard_type: hazard?.hazard_type || 'biological',
    description: hazard?.description || '',
    existing_controls: hazard?.existing_controls || '',
    likelihood: String(hazard?.likelihood || 3),
    severity: String(hazard?.severity || 3),
    is_significant: suggestion?.is_significant ?? hazard?.is_significant ?? false,
    justification: suggestion?.justification || hazard?.justification || '',
    control_type: suggestion?.control_type || hazard?.control_type || 'undetermined',
    decision_justification: suggestion?.decision_justification || hazard?.decision_justification || '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [stage, setStage] = useState(preparingCcp ? 1 : 0);
  const [savedHazard, setSavedHazard] = useState(null);
  const [savingCcp, setSavingCcp] = useState(false);
  const headingRef = useRef(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [stage]);

  function goToStage(next) {
    setError('');
    setStage(next);
  }

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (stage === 0) {
      goToStage(1);
      return;
    }
    const saveOnly = event.nativeEvent.submitter?.value === 'save-only';
    if (form.control_type !== 'undetermined' && !isDocumentedControlDecision(form)) {
      setError('Justifiez la décision de maîtrise avec au moins 8 caractères, sans texte provisoire.');
      return;
    }
    setSubmitting(true);

    const payload = {
      hazard_type: form.hazard_type,
      description: form.description,
      existing_controls: form.existing_controls || undefined,
      likelihood: Number(form.likelihood),
      severity: Number(form.severity),
      is_significant: form.is_significant,
      justification: form.justification || undefined,
      control_type: form.control_type,
      decision_justification: form.decision_justification,
    };

    let response;
    try {
      const existingId = savedHazard?.id || hazard?.id;
      response = existingId
        ? await api.patch(`/haccp/hazards/${existingId}`, payload)
        : await api.post(`/haccp/steps/${stepId}/hazards`, payload);
    } catch (err) {
      setError(err.response?.data?.error || "Impossible d'enregistrer ce danger.");
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    const updated = { ...hazard, ...response.data };
    setSavedHazard(updated);
    onProgress(updated);
    if (canPrepareCcp(updated) && !saveOnly) {
      goToStage(2);
    } else {
      onSaved(updated);
    }
  }

  return (
    <ModalShell title="Analyser un danger" onClose={onClose} wide busy={submitting || savingCcp}>
      <p className="mb-3 text-sm text-slate-600">{stepName ? `Étape du procédé : ${stepName}` : 'Décrivez le danger, choisissez sa maîtrise et organisez le suivi si nécessaire.'}</p>
      <ol aria-label="Progression de l’analyse" className="mb-4 grid grid-cols-3 gap-2 text-xs">
        {['Le danger', 'La maîtrise', 'Le suivi CCP'].map((label, index) => (
          <li key={label} aria-current={stage === index ? 'step' : undefined} className={`rounded-md px-2 py-2 ${stage === index ? 'bg-primary font-semibold text-white' : 'bg-slate-100 text-slate-500'}`}>
            {index + 1}. {label}{index === 2 && <span className="block">Si CCP retenu</span>}
          </li>
        ))}
      </ol>
      <h3 ref={headingRef} tabIndex={-1} className="mb-2 text-base font-semibold text-slate-900 outline-none">
        {stage === 0 ? 'Quel danger peut survenir ?' : stage === 1 ? 'Comment maîtriser ce danger ?' : 'Comment surveiller ce point critique ?'}
      </h3>
      {savedHazard && <p role="status" className="mb-3 rounded-md bg-emerald-50 p-3 text-xs text-emerald-800">Le danger et sa dernière décision ont été enregistrés. Les nouvelles modifications et le suivi en cours ne sont pas encore sauvegardés. Vous pouvez fermer et reprendre depuis la dernière décision enregistrée.</p>}
      {error && <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      <form hidden={stage === 2} onSubmit={handleSubmit} className="space-y-4">
        <fieldset disabled={submitting} className="space-y-4">
        {stage === 0 && <div className="space-y-4">
        <div>
          <label htmlFor="analysis-hazard-type" className="mb-1 block text-sm font-medium text-slate-700">Type de danger</label>
          <select id="analysis-hazard-type" value={form.hazard_type} onChange={(e) => updateField('hazard_type', e.target.value)} className={FIELD_CLASS}>
            {Object.entries(HAZARD_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="analysis-description" className="mb-1 block text-sm font-medium text-slate-700">Que peut-il arriver au produit ?</label>
          <AutoTextarea id="analysis-description" rows={2} required={stage === 0} value={form.description} onChange={(e) => updateField('description', e.target.value)} placeholder="Ex. : multiplication de bactéries si le produit reste trop longtemps au chaud." className={FIELD_CLASS} />
        </div>
        <div>
          <label htmlFor="analysis-controls" className="mb-1 block text-sm font-medium text-slate-700">Quelles précautions sont déjà prises ?</label>
          <AutoTextarea id="analysis-controls" rows={2} value={form.existing_controls} onChange={(e) => updateField('existing_controls', e.target.value)} placeholder="Hygiène, contrôle fournisseur, température, cuisson… Décrivez ce qui est réellement appliqué." className={FIELD_CLASS} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="analysis-likelihood" className="mb-1 block text-sm font-medium text-slate-700">Probabilité (1-5)</label>
            <select id="analysis-likelihood" value={form.likelihood} onChange={(e) => updateField('likelihood', e.target.value)} className={FIELD_CLASS}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="analysis-severity" className="mb-1 block text-sm font-medium text-slate-700">Gravité (1-5)</label>
            <select id="analysis-severity" value={form.severity} onChange={(e) => updateField('severity', e.target.value)} className={FIELD_CLASS}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="text-xs text-slate-500">1 = faible, 5 = forte. La note aide l’évaluation ; elle ne décide pas à elle seule d’un CCP.</p>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.is_significant} onChange={(e) => updateField('is_significant', e.target.checked)} className="mt-1 h-4 w-4 rounded border-slate-300 text-primary" />
          Ce danger nécessite une maîtrise pour la sécurité du produit (danger significatif).
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Pourquoi ce niveau de risque ?
          <AutoTextarea rows={2} value={form.justification} onChange={(e) => updateField('justification', e.target.value)} className={`${FIELD_CLASS} mt-1`} />
        </label>
        </div>}
        {stage === 1 && <div className="space-y-4">
        <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">{form.description}</p>
        <p className="text-sm text-slate-600">Choisissez la mesure adaptée avec l’équipe HACCP. Un danger important n’est pas automatiquement un CCP.</p>
        <label className="block text-sm font-medium text-slate-700">
          Quelle maîtrise retenez-vous ?
          <select value={form.control_type} onChange={(e) => updateField('control_type', e.target.value)} className={`${FIELD_CLASS} mt-1`}>
            <option value="undetermined">Je dois encore examiner la décision</option>
            <option value="prp">Bonnes pratiques / prérequis : pas de CCP à créer</option>
            <option value="ccp">Point critique (CCP) : un contrôle essentiel à cette étape</option>
            <option value="process_change">Le procédé doit être modifié avant utilisation</option>
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Pourquoi ce choix ?
          <AutoTextarea rows={3} minLength={stage === 1 && form.control_type !== 'undetermined' ? 8 : undefined} required={stage === 1 && form.control_type !== 'undetermined'} value={form.decision_justification} onChange={(e) => updateField('decision_justification', e.target.value)} placeholder="Expliquez pourquoi les mesures suffisent, pourquoi le contrôle est essentiel, ou ce qu’il reste à examiner. Tenez compte des étapes suivantes." className={`${FIELD_CLASS} mt-1`} />
        </label>
        {form.control_type === 'prp' && <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-900">Vous documentez les bonnes pratiques retenues. Aucun CCP ne sera créé.</p>}
        {form.control_type === 'ccp' && <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-900">La suite s’affichera ici : limites, contrôles et actions en cas d’écart. Le CCP restera en brouillon jusqu’à son approbation.</p>}
        {form.control_type === 'undetermined' && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">Vous pouvez enregistrer et reprendre plus tard. Cette décision reste à examiner avant l’activation du plan.</p>}
        {form.control_type === 'process_change' && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">Adaptez le procédé et réévaluez le danger avant activation. Aucun CCP ne sera créé.</p>}
        {hazard?.ccp && form.control_type !== 'ccp' && <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Un CCP existe déjà : cette décision ne le supprime pas, ni ses relevés. Faites revoir sa cohérence par l’équipe HACCP.</p>}
        <details className="rounded-lg border border-purple-200 p-3">
          <summary className="cursor-pointer text-sm font-medium text-purple-700">Besoin d’aide pour choisir ? Consulter l’IA</summary>
          <p className="my-2 text-xs text-slate-500">Facultatif : relisez la proposition avant de l’appliquer. L’équipe reste responsable de la décision.</p>
        <AiCcpSignificanceSuggestion
          hazardId={savedHazard?.id || hazard?.id}
          hazardType={form.hazard_type}
          description={form.description}
          existingControls={form.existing_controls}
          likelihood={Number(form.likelihood)}
          severity={Number(form.severity)}
          laterSteps={laterSteps}
          onGenerated={(suggestion) => {
            setForm((prev) => ({
              ...prev,
              is_significant: Boolean(suggestion.is_significant),
              justification: suggestion.justification || prev.justification,
              control_type: suggestion.control_type || 'undetermined',
              decision_justification: suggestion.decision_justification || suggestion.justification || prev.decision_justification,
            }));
          }}
        />

        </details>
        </div>}
        <div className="flex flex-wrap gap-2">
          {stage === 1 && <button type="button" onClick={() => goToStage(0)} className="min-h-[44px] rounded-md border border-slate-300 px-4 text-sm font-medium text-slate-700">Retour au danger</button>}
          <button type="submit" className="min-h-[44px] flex-1 rounded-md bg-primary px-4 py-3 text-sm font-medium text-white disabled:opacity-60">
            {submitting ? 'Enregistrement...' : stage === 0 ? 'Continuer : choisir la maîtrise' : form.control_type === 'ccp' ? 'Continuer : préparer le suivi' : 'Enregistrer et terminer'}
          </button>
          {stage === 1 && form.control_type === 'ccp' && <button type="submit" value="save-only" className="min-h-[44px] w-full text-sm font-medium text-slate-600 underline">Enregistrer le danger seulement, compléter le suivi plus tard</button>}
        </div>
        </fieldset>
      </form>
      {savedHazard && <div hidden={stage !== 2}>
        <CcpFormModal embedded
          hazardId={savedHazard.id}
          hazard={savedHazard}
          ccp={hazard?.ccp}
          suggestion={ccpSuggestion}
          initialDraft={initialCcpDraft}
          users={users}
          suggestedNumber={suggestedNumber}
          stepName={stepName}
          onBack={() => goToStage(1)}
          onBusyChange={setSavingCcp}
          onClose={onClose}
          onSaved={() => onSaved(savedHazard)}
        />
      </div>}
    </ModalShell>
  );
}

function CcpFormModal({ hazardId, hazard, ccp, suggestion, initialDraft, focusField, users, suggestedNumber, stepName, embedded = false, onBack, onBusyChange, onReviewDecision, onClose, onSaved }) {
  const [form, setForm] = useState(() => {
    const initial = {
      ccp_number: ccp?.ccp_number || suggestedNumber,
      critical_limits: ccp?.critical_limits || '',
      monitoring_procedure: ccp?.monitoring_procedure || '',
      monitoring_frequency: ccp?.monitoring_frequency || '',
      limit_min: ccp?.limit_min == null ? '' : String(ccp.limit_min),
      limit_max: ccp?.limit_max == null ? '' : String(ccp.limit_max),
      limit_unit: ccp?.limit_unit || '',
      monitoring_interval_hours: ccp?.monitoring_interval_hours == null ? '' : String(Number(ccp.monitoring_interval_hours)),
      monitoring_responsible: ccp?.monitoring_responsible || '',
      corrective_action_procedure: ccp?.corrective_action_procedure || '',
      verification_procedure: ccp?.verification_procedure || '',
      verification_frequency: ccp?.verification_frequency || '',
      record_keeping_procedure: ccp?.record_keeping_procedure || '',
      validation_source: ccp?.validation_source || '',
      validation_evidence: ccp?.validation_evidence || '',
      ai_generated: Boolean(ccp?.ai_generated),
    };
    if (initialDraft) return initialDraft;
    return suggestion ? applyCcpSuggestion(initial, suggestion, suggestedNumber) : initial;
  });
  const [appliedSuggestion, setAppliedSuggestion] = useState(suggestion || null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef(null);
  const [proofsOpen, setProofsOpen] = useState(false);
  const [fieldToFocus, setFieldToFocus] = useState(null);
  const issues = ccpValidationIssues(form);
  const guidance = ccpSuggestionGuidance(appliedSuggestion, form);
  const decisionRequired = !ccp && !canPrepareCcp(hazard);

  function focusValidationField(field) {
    if (['validation_source', 'validation_evidence', 'verification_procedure', 'verification_frequency', 'record_keeping_procedure'].includes(field)) {
      setProofsOpen(true);
    }
    setFieldToFocus({ field });
  }

  useEffect(() => {
    if (focusField) focusValidationField(focusField);
  }, [focusField]);

  useLayoutEffect(() => {
    if (!fieldToFocus) return;
    const input = formRef.current?.elements.namedItem(fieldToFocus.field);
    if (input instanceof HTMLElement) {
      let ancestor = input.parentElement;
      while (ancestor && ancestor !== formRef.current) {
        if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
        ancestor = ancestor.parentElement;
      }
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [fieldToFocus]);

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (decisionRequired) {
      setError('Enregistrez la décision de maîtrise du danger avant de créer ce CCP.');
      return;
    }
    setSubmitting(true);
    onBusyChange?.(true);

    const payload = { ...form, monitoring_responsible: form.monitoring_responsible || undefined };

    let response;
    try {
      response = ccp ? await api.patch(`/haccp/ccps/${ccp.id}`, payload) : await api.post(`/haccp/hazards/${hazardId}/ccps`, payload);
    } catch (err) {
      setError(err.response?.data?.error || "Impossible d'enregistrer ce point critique.");
      setSubmitting(false);
      onBusyChange?.(false);
      return;
    }
    setSubmitting(false);
    onBusyChange?.(false);
    onSaved(response.data);
  }

  const content = (
    <>
      {decisionRequired && <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <p>La décision CCP doit être enregistrée et justifiée dans le danger avant la création du brouillon.</p>
        <button type="button" onClick={() => onReviewDecision(form)} className="mt-2 min-h-[44px] rounded-md border border-amber-300 bg-white px-3 font-medium">Documenter la décision du danger</button>
        <p className="mt-1 text-xs">Votre saisie CCP sera conservée pendant cette étape.</p>
      </div>}
      {error && <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
        <fieldset disabled={submitting} className="space-y-4">
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Enregistrement en brouillon. {ccp && isOperationalCcp(ccp) ? 'Modifier ce CCP suspend sa surveillance jusqu’à une nouvelle approbation.' : 'La surveillance sera autorisée après approbation explicite et vérification des preuves.'}
        </p>
        <details className="rounded-md border border-slate-200 bg-slate-50 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">Préparation : {CCP_VALIDATION_FIELDS.length - issues.length}/{CCP_VALIDATION_FIELDS.length} éléments renseignés — voir ce qui manque</summary>
          <p className="mt-1 text-xs text-slate-600">Vous pouvez enregistrer un brouillon sans compléter tous les éléments d’approbation. L’approbation reste une étape distincte après vérification des preuves.</p>
          {issues.length > 0 ? <ul className="mt-2 flex flex-wrap gap-2">
            {issues.map(({ field, message }) => <li key={field}>
              <button type="button" onClick={() => focusValidationField(field)}
                className="min-h-[36px] rounded-md border border-amber-300 bg-white px-2 py-1 text-left text-xs text-amber-900 hover:bg-amber-50">
                {message}
              </button>
            </li>)}
          </ul> : <p className="mt-2 text-xs text-emerald-700">Champs requis renseignés. Enregistrez, puis vérifiez et approuvez dans « Préparer les CCP ».</p>}
        </details>
        {suggestion && (
          <p className="rounded-md border border-purple-200 bg-purple-50 px-3 py-2 text-sm text-purple-800">
            Proposition IA préremplie. Vérifiez et ajustez les valeurs, notamment les limites chiffrées, avant d’enregistrer.
          </p>
        )}
        {appliedSuggestion && (
          <div className="rounded-md border border-purple-200 bg-purple-50 p-3 text-sm text-purple-900" role="status">
            <p>Les champs techniques ont été préremplis. Relisez les limites, les fréquences et les procédures avant d’enregistrer.</p>
            <p className="mt-1">Le responsable, les sources et les preuves déjà saisis sont conservés : confirmez qu’ils correspondent toujours à ce CCP. Les éléments manquants restent à compléter avec des informations réelles.</p>
            {!form.limit_min && !form.limit_max && <p className="mt-1">Limites chiffrées non déduites : critères multiples ou ambigus. Choisissez la mesure suivie et ses bornes ; le texte complet des limites reste à respecter.</p>}
          </div>
        )}
        {hazard && !suggestion && (
          <details className="rounded-lg border border-purple-200 p-3">
            <summary className="cursor-pointer text-sm font-medium text-purple-700">Besoin d’aide pour définir le suivi ? Consulter l’IA</summary>
          <AiCcpDefinitionSuggestion
            hazardId={hazard.id}
            hazardType={hazard.hazard_type}
            description={hazard.description}
            existingControls={hazard.existing_controls}
            likelihood={hazard.likelihood}
            severity={hazard.severity}
            justification={hazard.justification}
            stepName={stepName}
            onGenerated={(suggestion) => {
              setForm((prev) => applyCcpSuggestion(prev, suggestion, suggestedNumber));
              setAppliedSuggestion(suggestion);
            }}
          />
          </details>
        )}
        <fieldset className="space-y-4 rounded-lg border border-slate-200 p-4">
          <legend className="px-1 text-sm font-semibold text-slate-900">1. Quelle limite respecter ?</legend>
        <div>
          <label htmlFor="ccp-number" className="mb-1 block text-sm font-medium text-slate-700">Numéro du CCP</label>
          <input id="ccp-number" type="text" placeholder="Ex : CCP1" value={form.ccp_number} onChange={(e) => updateField('ccp_number', e.target.value)} className={FIELD_CLASS} />
        </div>
        <div>
          <label htmlFor="ccp-critical-limits" className="mb-1 block text-sm font-medium text-slate-700">Limites critiques</label>
          <AutoTextarea id="ccp-critical-limits" name="critical_limits" rows={2} required value={form.critical_limits} onChange={(e) => updateField('critical_limits', e.target.value)} placeholder="Décrivez la valeur ou le critère validé pour votre produit et votre procédé." className={FIELD_CLASS} />
        </div>
        </fieldset>
        <fieldset className="space-y-4 rounded-lg border border-slate-200 p-4">
          <legend className="px-1 text-sm font-semibold text-slate-900">2. Comment contrôler, quand et par qui ?</legend>
        <div>
          <label htmlFor="ccp-monitoring" className="mb-1 block text-sm font-medium text-slate-700">Méthode de contrôle</label>
          <AutoTextarea id="ccp-monitoring" name="monitoring_procedure" rows={2} required value={form.monitoring_procedure} onChange={(e) => updateField('monitoring_procedure', e.target.value)} placeholder="Ex. : Mesurer au cœur du produit avec une sonde désinfectée et étalonnée." className={FIELD_CLASS} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ccp-frequency" className="mb-1 block text-sm font-medium text-slate-700">À quelle fréquence ?</label>
            <input id="ccp-frequency" name="monitoring_frequency" type="text" placeholder="Ex. : Par lot, quotidien" value={form.monitoring_frequency} onChange={(e) => updateField('monitoring_frequency', e.target.value)} className={FIELD_CLASS} />
          </div>
          <div>
            <label htmlFor="ccp-responsible" className="mb-1 block text-sm font-medium text-slate-700">Qui effectue le contrôle ?</label>
            <select id="ccp-responsible" name="monitoring_responsible" value={form.monitoring_responsible} onChange={(e) => updateField('monitoring_responsible', e.target.value)} className={FIELD_CLASS}>
              <option value="">À désigner</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.full_name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <details className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">Configurer le verdict chiffré et les rappels</summary>
          <p className="my-2 text-xs text-slate-500">Sans bornes chiffrées, le verdict est saisi manuellement. Les rappels ne remplacent pas la fréquence de contrôle.</p>
          <CcpLimitsFields form={form} updateField={updateField} />
        </details>
        </fieldset>
        <fieldset className="space-y-4 rounded-lg border border-slate-200 p-4">
          <legend className="px-1 text-sm font-semibold text-slate-900">3. Que faire en cas d’écart ?</legend>
        <div>
          <label htmlFor="ccp-corrective" className="mb-1 block text-sm font-medium text-slate-700">Actions correctives prévues</label>
          <AutoTextarea id="ccp-corrective" name="corrective_action_procedure" rows={2} value={form.corrective_action_procedure} onChange={(e) => updateField('corrective_action_procedure', e.target.value)} placeholder="Précisez le blocage des produits, leur devenir, le retour à la maîtrise et qui décide." className={FIELD_CLASS} />
        </div>
        </fieldset>
        <details open={proofsOpen} onToggle={(event) => setProofsOpen(event.currentTarget.open)} className="rounded-lg border border-slate-200 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">4. Preuves et vérification — à compléter avant approbation</summary>
          <p className="my-3 text-xs text-slate-500">Vous pouvez enregistrer le brouillon maintenant. Ces éléments restent obligatoires avant la mise en service.</p>
          {proofsOpen && <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Procédure de vérification</label>
            <AutoTextarea name="verification_procedure" rows={2} value={form.verification_procedure} onChange={(e) => updateField('verification_procedure', e.target.value)} placeholder="Ex. : Vérifier l’étalonnage de la sonde et contrôler un relevé sur les fiches." className={FIELD_CLASS} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Fréquence de vérification</label>
            <input name="verification_frequency" type="text" placeholder="Ex. : Par lot, mensuel" value={form.verification_frequency} onChange={(e) => updateField('verification_frequency', e.target.value)} className={FIELD_CLASS} />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Enregistrements à conserver</label>
          <AutoTextarea name="record_keeping_procedure" rows={2} value={form.record_keeping_procedure} onChange={(e) => updateField('record_keeping_procedure', e.target.value)} placeholder="Ex. : Fiche de réception datée avec température relevée et signature du contrôleur." className={FIELD_CLASS} />
        </div>
        <label className="block text-sm font-medium text-slate-700">
          Source des limites et des mesures de maîtrise
          <AutoTextarea name="validation_source" rows={2} value={form.validation_source} onChange={(e) => updateField('validation_source', e.target.value)} placeholder="Ex. : GBPH restauration, chapitre « réception des produits réfrigérés » — précisez la version et la page consultées." className={`${FIELD_CLASS} mt-1`} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Preuves de validation et confirmation de cohérence
          <AutoTextarea name="validation_evidence" rows={3} value={form.validation_evidence} onChange={(e) => updateField('validation_evidence', e.target.value)} placeholder="Ex. : Essai sur 3 livraisons avec sonde étalonnée : températures conformes consignées sur les fiches de réception." className={`${FIELD_CLASS} mt-1`} />
          <span className="mt-1 block text-xs font-normal text-slate-500">Au moins 20 caractères avant approbation : décrivez les preuves réelles et leurs références. La longueur seule ne garantit pas leur validité.</span>
        </label>
        {appliedSuggestion && (
          <aside className="space-y-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
            <p className="font-semibold">Aide à la validation — pas une preuve de conformité</p>
            <p><strong>Sources à consulter :</strong> {guidance.source}</p>
            <p><strong>Preuves à réunir :</strong> {guidance.evidence}</p>
            <p>Cette aide n’est pas copiée dans les champs de validation. Renseignez uniquement les références consultées et les preuves réellement disponibles.</p>
          </aside>
        )}
          </div>}
        </details>
        {onBack && <button type="button" onClick={onBack} className="min-h-[44px] rounded-md border border-slate-300 px-4 text-sm font-medium text-slate-700">Retour à la maîtrise</button>}
        <button type="submit" disabled={submitting || decisionRequired} className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60">
          {submitting ? 'Enregistrement...' : 'Enregistrer le suivi en brouillon'}
        </button>
        </fieldset>
      </form>
    </>
  );
  return embedded ? content : (
    <ModalShell title={ccp ? 'Modifier le suivi CCP' : 'Préparer le suivi CCP'} onClose={onClose} wide busy={submitting}>
      {content}
    </ModalShell>
  );
}

function CreateCapaFromLogModal({ log, ccp, users, services, priorityDelays, onClose, onCreated }) {
  const [form, setForm] = useState({
    title: '',
    service_id: '',
    priority: 'medium',
    severity: 'medium',
    assigned_to: '',
    due_date: priorityDelays ? addDaysToToday(priorityDelays.medium) : '',
    root_cause: '',
    corrective_action: '',
    preventive_action: '',
  });
  const [dueDateTouched, setDueDateTouched] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function handlePriorityChange(priority) {
    setForm((prev) => ({
      ...prev,
      priority,
      severity: priority,
      due_date: !dueDateTouched && priorityDelays ? addDaysToToday(priorityDelays[priority]) : prev.due_date,
    }));
  }

  function handleAiGenerated(suggestion) {
    if (suggestion.overall_priority) handlePriorityChange(suggestion.overall_priority);
    setForm((prev) => ({
      ...prev,
      root_cause: suggestion.root_causes?.length ? suggestion.root_causes.map((c) => `- ${c}`).join('\n') : prev.root_cause,
      preventive_action: suggestion.preventive_actions?.length
        ? suggestion.preventive_actions.map((a) => `- ${a}`).join('\n')
        : prev.preventive_action,
    }));
  }

  function handleAiSelectAction(action) {
    updateField('corrective_action', action.description ? `${action.title}\n\n${action.description}` : action.title);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    const payload = {
      title: form.title,
      service_id: form.service_id || undefined,
      priority: form.priority,
      severity: form.severity,
      assigned_to: form.assigned_to || undefined,
      due_date: form.due_date || undefined,
      root_cause: form.root_cause || undefined,
      corrective_action: form.corrective_action || undefined,
      preventive_action: form.preventive_action || undefined,
    };

    let response;
    try {
      response = await api.post(`/haccp/monitoring-logs/${log.id}/create-capa`, payload);
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de créer la CAPA.');
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    onCreated(response.data);
  }

  return (
    <ModalShell title="Créer une CAPA depuis cette dérive" onClose={onClose} wide>
      {error && <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Objet de la CAPA</label>
          <input type="text" required value={form.title} onChange={(e) => updateField('title', e.target.value)} className={FIELD_CLASS} />
        </div>

        <AiCapaSuggestion
          source={{ type: 'haccp_log', id: log.id }}
          context={`Dérive de surveillance HACCP sur le point critique ${ccp.ccp_number || ''} (limites critiques : ${ccp.critical_limits}). Valeur relevée hors limites : ${log.recorded_value}.${log.corrective_action_taken ? ` Action corrective déjà prise sur le terrain : ${log.corrective_action_taken}.` : ''}`}
          onGenerated={handleAiGenerated}
          onSelectAction={handleAiSelectAction}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Gravité</label>
            <select value={form.priority} onChange={(e) => handlePriorityChange(e.target.value)} className={FIELD_CLASS}>
              {Object.entries(CAPA_PRIORITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Échéance</label>
            <input
              type="date"
              value={form.due_date}
              onChange={(e) => {
                setDueDateTouched(true);
                updateField('due_date', e.target.value);
              }}
              className={FIELD_CLASS}
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Cause identifiée</label>
          <AutoTextarea rows={2} value={form.root_cause} onChange={(e) => updateField('root_cause', e.target.value)} className={FIELD_CLASS} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Action corrective</label>
          <AutoTextarea rows={2} value={form.corrective_action} onChange={(e) => updateField('corrective_action', e.target.value)} className={FIELD_CLASS} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Action préventive</label>
          <AutoTextarea rows={2} value={form.preventive_action} onChange={(e) => updateField('preventive_action', e.target.value)} className={FIELD_CLASS} />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Service</label>
            <select value={form.service_id} onChange={(e) => updateField('service_id', e.target.value)} className={FIELD_CLASS}>
              <option value="">Aucun</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Assigné à</label>
            <select value={form.assigned_to} onChange={(e) => updateField('assigned_to', e.target.value)} className={FIELD_CLASS}>
              <option value="">Non assigné</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.full_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button type="submit" disabled={submitting} className="w-full rounded-md bg-primary py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-60">
          {submitting ? 'Création...' : 'Créer la CAPA'}
        </button>
      </form>
    </ModalShell>
  );
}

function HazardCard({ hazard, canManage, onEditHazard, onDeleteHazard, onAddCcp, onEditCcp, onDeleteCcp }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-slate-500">{HAZARD_TYPE_LABELS[hazard.hazard_type]}</p>
        <div className="-my-2 flex shrink-0 items-center gap-1">
          <HazardScoreBadge score={hazard.risk_score} />
          {canManage && (
            <>
              <button type="button" onClick={() => onEditHazard(hazard)} aria-label="Modifier" className="rounded-md p-3 text-slate-500 hover:bg-slate-100 hover:text-primary sm:p-1.5">
                <Pencil size={14} />
              </button>
              <button type="button" onClick={() => onDeleteHazard(hazard)} aria-label="Supprimer" className="rounded-md p-3 text-slate-500 hover:bg-slate-100 hover:text-red-600 sm:p-1.5">
                <Trash2 size={14} />
              </button>
            </>
          )}
        </div>
      </div>
      <div className="min-w-0">
        <p className="mt-0.5 break-words text-sm font-medium text-slate-800">{hazard.description}</p>
        {hazard.existing_controls && <p className="mt-1 break-words text-xs text-slate-500">Maîtrise actuelle : {hazard.existing_controls}</p>}
        <p className="mt-1 text-xs font-medium text-slate-700">Décision : {CONTROL_TYPE_LABELS[hazard.control_type] || CONTROL_TYPE_LABELS.undetermined}</p>
        {hazard.decision_justification && <details className="mt-2 text-xs text-slate-500">
          <summary className="min-h-[32px] cursor-pointer font-medium">Pourquoi cette décision ?</summary>
          <p className="mt-1 whitespace-pre-wrap">{hazard.decision_justification}</p>
        </details>}
        {hazard.is_significant && (
          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
            Danger significatif
          </p>
        )}
      </div>

      {canManage && <button type="button" onClick={() => onEditHazard(hazard)} className="mt-3 min-h-[44px] rounded-md bg-primary px-4 py-2 text-sm font-medium text-white">Analyser ce danger</button>}

      {(hazard.ccp || hazard.control_type === 'ccp') && (
        <div className="mt-3 rounded-md border border-dashed border-slate-300 p-3">
          {hazard.ccp ? (
            <div>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-slate-900">
                  Point critique {hazard.ccp.ccp_number ? `— ${hazard.ccp.ccp_number}` : ''}
                  <span className="ml-2 text-xs font-normal text-slate-500">{CCP_APPROVAL_LABELS[hazard.ccp.status] || 'Statut à vérifier'}</span>
                </p>
                {canManage && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" onClick={() => onEditCcp(hazard.ccp, hazard)} aria-label="Modifier" className="rounded-md p-3 text-slate-500 hover:bg-slate-100 hover:text-primary sm:p-1.5">
                      <Pencil size={14} />
                    </button>
                    <button type="button" onClick={() => onDeleteCcp(hazard.ccp)} aria-label="Supprimer" className="rounded-md p-3 text-slate-500 hover:bg-slate-100 hover:text-red-600 sm:p-1.5">
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Limites critiques : {hazard.ccp.critical_limits}
                {hazard.ccp.limits_text ? ` (${hazard.ccp.limits_text})` : ''}
              </p>
              <p className="text-xs text-slate-500">
                Surveillance : {hazard.ccp.monitoring_procedure}
                {hazard.ccp.monitoring_interval_hours ? ` — rappel toutes les ${formatInterval(hazard.ccp.monitoring_interval_hours)}` : ''}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {isOperationalCcp(hazard.ccp) && <CcpStatusChip ccp={hazard.ccp} />}
                {hazard.ccp.last_reading && (
                  <span className="text-xs text-slate-500">
                    Dernier relevé : <span className={hazard.ccp.last_reading.within_limits ? 'text-emerald-700' : 'font-medium text-red-700'}>{hazard.ccp.last_reading.recorded_value}</span>
                  </span>
                )}
                {hazard.ccp.monitoring_state !== 'no_schedule' && <span className="text-xs text-slate-400">{describeDue(hazard.ccp)}</span>}
              </div>
            </div>
          ) : (
            canManage && (canPrepareCcp(hazard) ? (
              <button type="button" onClick={() => onAddCcp(hazard)} className="flex min-h-[40px] items-center gap-1 text-sm font-medium text-primary hover:underline sm:min-h-0">
                <Plus size={14} />
                Compléter le suivi CCP
              </button>
            ) : (
              <div className="text-sm text-amber-900">
                <p>Le choix CCP reste à justifier. Utilisez « Analyser ce danger » pour poursuivre.</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function SurveillanceTab({ plan, mode, initialCcpId, users, services, priorityDelays, canManage, canManagePlan, onCapaCreated, onReadingSaved, onOpenCcpEditor, onOpenHazardEditor, onPrepare, onAnalyze }) {
  const navigate = useNavigate();
  const preparation = mode === 'ccps';
  const planCcps = plan.steps.flatMap((step) =>
    step.hazards.filter((h) => h.ccp).map((h) => ({ ...h.ccp, hazard: h, hazardDescription: h.description, stepName: step.name }))
  );
  const allCcps = preparation ? planCcps : planCcps.filter(isOperationalCcp);
  const [selectedCcpId, setSelectedCcpId] = useState(initialCcpId || allCcps[0]?.id || '');
  const [logs, setLogs] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(!preparation);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [error, setError] = useState('');
  const [capaLog, setCapaLog] = useState(null);
  const [chartKey, setChartKey] = useState(0);
  const [creatingRisk, setCreatingRisk] = useState(false);

  const selectedCcp = allCcps.find((c) => c.id === selectedCcpId) || allCcps[0];
  const effectiveCcpId = selectedCcp?.id || '';

  useEffect(() => {
    let cancelled = false;
    setLogs([]);
    setError('');
    if (!effectiveCcpId || (preparation && !historyOpen)) {
      setLoadingLogs(false);
      return;
    }
    setLoadingLogs(true);
    api.get(`/haccp/ccps/${effectiveCcpId}/monitoring-logs`)
      .then(({ data }) => { if (!cancelled) setLogs(data); })
      .catch((err) => { if (!cancelled) setError(err.response?.data?.error || 'Impossible de charger les relevés de surveillance.'); })
      .finally(() => { if (!cancelled) setLoadingLogs(false); });
    return () => { cancelled = true; };
  }, [effectiveCcpId, preparation, historyOpen]);

  function handleReadingSaved(log) {
    setLogs((prev) => [log, ...prev]);
    setChartKey((key) => key + 1);
    onReadingSaved();
  }

  // Des dérives qui reviennent : plus une affaire d'action immédiate mais de cause — on ouvre un risque (brouillon à
  // coter) que la personne complète, la CAPA se crée depuis le relevé hors limites concerné.
  async function handleCreateRisk() {
    setCreatingRisk(true);
    setError('');
    const label = selectedCcp.ccp_number ? `CCP ${selectedCcp.ccp_number}` : 'un point critique';
    try {
      const { data } = await api.post('/risks', {
        title: `Dérives répétées — ${label} (${plan.title})`,
        description: `${selectedCcp.recent_deviations} relevés hors limites en 7 jours sur ${label} (« ${selectedCcp.hazardDescription} », étape « ${selectedCcp.stepName} »). Limites critiques : ${selectedCcp.critical_limits}. Cause à identifier et maîtrise à renforcer.`,
        category: 'Sécurité alimentaire',
        service_id: plan.service_id || undefined,
        likelihood: 4,
        impact: 4,
      });
      navigate(`/risks/${data.id}`);
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de créer le risque.');
      setCreatingRisk(false);
    }
  }

  return (
    <div className="mt-4">
      {preparation && (
        <details className="mb-4 rounded-xl border border-purple-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-medium text-purple-700">Besoin d’aide ? Consulter les propositions IA</summary>
          <p className="my-3 text-xs text-slate-500">Facultatif : les propositions préparent des brouillons, jamais une approbation ni une preuve.</p>
          <AiHaccpSurveillanceSuggestion
            plan={plan}
            canManage={canManagePlan}
            onSaved={onReadingSaved}
            onOpenCcpEditor={onOpenCcpEditor}
            onOpenHazardEditor={onOpenHazardEditor}
          />
        </details>
      )}

      {allCcps.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
          <p>{preparation ? 'Aucun CCP défini. Créez les CCP retenus depuis les dangers. Si aucun CCP n’est nécessaire, justifiez cette conclusion dans le dossier.' : 'Aucun CCP opérationnel à relever. Les brouillons doivent être complétés et approuvés ; un plan sans CCP ne nécessite pas de relevé CCP.'}</p>
          {preparation ? <button type="button" onClick={onAnalyze} className="mt-3 min-h-[44px] rounded-md border border-slate-300 bg-white px-3 font-medium text-primary">Ouvrir les dangers</button> : <button type="button" onClick={() => onPrepare()} className="mt-3 min-h-[44px] rounded-md border border-slate-300 bg-white px-3 font-medium text-primary">Consulter les CCP à préparer</button>}
        </div>
      ) : (
        <>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select value={effectiveCcpId} onChange={(e) => setSelectedCcpId(e.target.value)} aria-label="Point critique" className={`${FIELD_CLASS} sm:flex-1`}>
          {allCcps.map((ccp) => (
            <option key={ccp.id} value={ccp.id}>
              {ccp.ccp_number ? `${ccp.ccp_number} — ` : ''}
              {ccp.stepName} — {CCP_APPROVAL_LABELS[ccp.status] || 'Statut à vérifier'}
            </option>
          ))}
        </select>
        {!preparation && <Link to="/haccp/today" className="flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <ClipboardList size={15} />
          Relevés du jour
        </Link>}
      </div>
      <p className="mt-2 break-words text-sm text-slate-700">{selectedCcp?.hazardDescription}</p>

      {error && <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

      {selectedCcp && (
        <>
          {preparation ? <div className="mt-3">
            <CcpApprovalCard key={selectedCcp.id} ccp={selectedCcp} canManage={canManagePlan} onEdit={(field) => onOpenCcpEditor(selectedCcp.hazard, undefined, field)} onApproved={onReadingSaved} />
          </div> : <p className="mt-3 text-xs text-slate-600">
            {CCP_APPROVAL_LABELS[selectedCcp.status]}.
            {selectedCcp.status === 'legacy' && ' Suivi historique conservé ; les preuves de validation restent à documenter.'}
            <button type="button" onClick={() => onPrepare(selectedCcp.id)} className="ml-2 min-h-[40px] font-medium text-primary underline">Consulter la fiche CCP</button>
          </p>}
          {!preparation && isOperationalCcp(selectedCcp) && (
          <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <CcpStatusChip ccp={selectedCcp} />
            {selectedCcp.monitoring_state !== 'no_schedule' && <span className="text-xs text-slate-500">{describeDue(selectedCcp)}</span>}
            {selectedCcp.monitoring_state === 'no_schedule' && <span className="text-xs text-slate-400">Aucun rappel : renseignez un intervalle dans le CCP.</span>}
          </div>

          {selectedCcp.repeated_deviation && canManagePlan && (
            <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <p className="flex items-start gap-2">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>
                  <strong>{selectedCcp.recent_deviations} relevés hors limites en 7 jours.</strong> Traitez la cause : créez une CAPA depuis le dernier relevé hors limites ci-dessous, ou ouvrez un risque.
                </span>
              </p>
              <button type="button" onClick={handleCreateRisk} disabled={creatingRisk} className="mt-2 min-h-[40px] rounded-md border border-red-300 bg-white px-3 text-xs font-medium text-red-800 hover:bg-red-100 disabled:opacity-60">
                {creatingRisk ? 'Création...' : 'Ouvrir un risque'}
              </button>
            </div>
          )}

          {plan.status === 'archived' ? (
            <p role="status" className="mt-4 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">Plan archivé : les relevés sont consultables, mais aucune nouvelle saisie n’est possible.</p>
          ) : (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-sm font-semibold text-slate-900">Nouveau relevé</p>
              <p className="mb-3 text-xs text-slate-500">Limites critiques : {selectedCcp.limits_text || selectedCcp.critical_limits}</p>
              {plan.status !== 'active' && <p className="mb-3 text-xs text-amber-700">Ce relevé est enregistré sur ce plan, mais « Relevés du jour » ne liste que les plans actifs.</p>}
              <ReadingForm key={selectedCcp.id} ccp={{ ...selectedCcp, limits: selectedCcp.limit_min !== null || selectedCcp.limit_max !== null ? { min: selectedCcp.limit_min === null ? null : Number(selectedCcp.limit_min), max: selectedCcp.limit_max === null ? null : Number(selectedCcp.limit_max), unit: selectedCcp.limit_unit || '' } : null }} onSaved={handleReadingSaved} />
            </div>
          )}

          <CcpMonitoringChart ccp={selectedCcp} refreshKey={chartKey} showAlert={!canManage} />
          </>
          )}
        </>
      )}

      <details open={historyOpen} onToggle={(event) => setHistoryOpen(event.currentTarget.open)} className="mt-4 space-y-2">
        <summary className="min-h-[40px] cursor-pointer text-sm font-semibold text-slate-900">{preparation ? 'Consulter l’historique conservé de ce CCP' : 'Historique des relevés'}</summary>
        {loadingLogs ? (
          <div className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ) : logs.length === 0 ? (
          <p className="rounded-md border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">Aucun relevé pour ce point critique.</p>
        ) : (
          logs.map((log) => (
            <div key={log.id} className={`rounded-lg border p-3 ${log.within_limits ? 'border-slate-200 bg-white' : 'border-red-200 bg-red-50'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-slate-900">
                    {log.recorded_value}{' '}
                    <span className={log.within_limits ? 'text-emerald-700' : 'text-red-700'}>
                      {log.within_limits ? '· Conforme' : '· Hors limites'}
                    </span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateTime(log.recorded_at)}
                    {log.recorded_by_user ? ` · ${log.recorded_by_user.full_name}` : ''}
                  </p>
                  {log.corrective_action_taken && <p className="mt-1 break-words text-xs text-slate-600">Action corrective : {log.corrective_action_taken}</p>}
                  {[
                    ['lot_reference', 'Lot / produits concernés'],
                    ['product_disposition', 'Blocage / maîtrise des produits'],
                    ['disposition_decision', 'Décision sur le devenir des produits'],
                    ['return_to_control', 'Retour à la maîtrise'],
                    ['effectiveness_verification', 'Vérification de l’efficacité'],
                  ].map(([field, label]) => log[field] ? <p key={field} className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{label} : {log[field]}</p> : null)}
                </div>
                {!log.within_limits && (
                  <div>
                    {log.linked_capa ? (
                      <Link to={`/capas/${log.linked_capa.id}`} className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 sm:min-h-0">
                        <ClipboardCheck size={14} />
                        CAPA {log.linked_capa.number}
                      </Link>
                    ) : (
                      canManagePlan && (
                        <button
                          type="button"
                          onClick={() => setCapaLog(log)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-primary px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/5 sm:min-h-0"
                        >
                          <ClipboardCheck size={14} />
                          Créer une CAPA
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </details>

      {capaLog && selectedCcp && (
        <CreateCapaFromLogModal
          log={capaLog}
          ccp={selectedCcp}
          users={users}
          services={services}
          priorityDelays={priorityDelays}
          onClose={() => setCapaLog(null)}
          onCreated={(capa) => {
            setLogs((prev) => prev.map((l) => (l.id === capaLog.id ? { ...l, linked_capa: capa } : l)));
            setCapaLog(null);
            onCapaCreated();
          }}
        />
      )}
        </>
      )}
    </div>
  );
}

export default function HaccpDetail() {
  const { id, view, stepId } = useParams();
  const { withEvidenceSelection, onExportSelectionChange } = useEvidenceExportSelection(id);
  const navigate = useNavigate();
  const goBack = useSmartBack('/haccp');
  const currentUser = useCurrentUser();
  const canManage = isManagerRole(currentUser?.role);
  const [plan, setPlan] = useState(null);
  const canManagePlan = canManage && plan?.status !== 'archived';
  const [services, setServices] = useState([]);
  const users = useUsers();
  const [priorityDelays, setPriorityDelays] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [methodologyProgress, setMethodologyProgress] = useState(null);
  const [methodologyError, setMethodologyError] = useState('');
  const [unlockReason, setUnlockReason] = useState('');
  const [focusedCcpId, setFocusedCcpId] = useState('');
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [linksKey, setLinksKey] = useState(0);
  const [stepModal, setStepModal] = useState(null); // { step } | { new: true } | null
  const [hazardModal, setHazardModal] = useState(null); // { stepId, hazard?, laterSteps }
  const [ccpModal, setCcpModal] = useState(null); // { hazardId, hazard, ccp? }

  useEffect(() => {
    if (view === 'stage' || view === 'method') window.scrollTo(0, 0);
  }, [view, stepId]);

  function openCcpEditor(hazard, suggestion, focusField, initialDraft) {
    if (!hazard.ccp) {
      const step = plan.steps.find((item) => item.hazards.some((itemHazard) => itemHazard.id === hazard.id));
      setHazardModal({
        stepId: step.id,
        hazard,
        laterSteps: plan.steps.filter((item) => item.step_number > step.step_number),
        preparingCcp: true,
        pendingCcp: { suggestion, focusField, initialDraft },
      });
      return;
    }
    setCcpModal({ hazardId: hazard.id, hazard, ccp: hazard.ccp || undefined, suggestion, focusField, initialDraft });
  }

  async function loadMethodologyProgress() {
    setMethodologyProgress(null);
    setMethodologyError('');
    try {
      const { data } = await api.get(`/haccp/plans/${id}/workflow`);
      setMethodologyProgress(data);
    } catch (workflowError) {
      setMethodologyError(workflowError.response?.data?.error || 'Impossible de charger la progression des 12 étapes.');
    }
  }

  async function loadPlan() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/haccp/plans/${id}`);
      setPlan(data);
    } catch {
      setError('Impossible de charger ce plan HACCP.');
    } finally {
      setLoading(false);
    }
    await loadMethodologyProgress();
  }

  // Recharge le plan sans écran de chargement (après un relevé, une CAPA…) : les états de surveillance des CCP
  // restent ainsi à jour sans faire clignoter la page.
  async function refreshPlan() {
    setError('');
    const planRefresh = api.get(`/haccp/plans/${id}`)
      .then(({ data }) => setPlan(data))
      .catch((err) => setError(err.response?.data?.error || "L'enregistrement est terminé, mais l'actualisation du plan a échoué."));
    await Promise.all([planRefresh, loadMethodologyProgress()]);
  }

  useEffect(() => {
    loadPlan();
    api.get('/services').then(({ data }) => setServices(data.filter((service) => service.is_active))).catch(() => {});
    api.get('/capas/priority-delays').then(({ data }) => setPriorityDelays(data)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleStatusChange(event) {
    const status = event.target.value;
    try {
      const { data } = await api.patch(`/haccp/plans/${id}`, { status });
      setPlan((prev) => ({ ...prev, ...data }));
      await refreshPlan();
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de mettre à jour le statut.');
    }
  }

  async function handleMethodStepStatus(status) {
    setMethodologyError('');
    try {
      const { data } = await api.post(`/haccp/plans/${id}/workflow/${selectedMethodStep}/status`, { status });
      setMethodologyProgress(data);
    } catch (err) {
      setMethodologyError(err.response?.data?.error || 'Impossible de mettre à jour le statut de cette étape.');
    }
  }

  async function handleMethodStepUnlock(event) {
    event.preventDefault();
    setMethodologyError('');
    try {
      const { data } = await api.post(`/haccp/plans/${id}/workflow/${selectedMethodStep}/unlock`, { reason: unlockReason });
      setMethodologyProgress(data);
      setUnlockReason('');
    } catch (err) {
      setMethodologyError(err.response?.data?.error || 'Impossible de déverrouiller cette étape.');
    }
  }

  async function handleExportPdf() {
    const tab = openBlankTab();
    setError('');
    setExportingPdf(true);
    try {
      const response = await api.get(withEvidenceSelection(`/haccp/plans/${id}/pdf`), { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      if (tab) tab.location.href = url;
    } catch {
      tab?.close();
      setError("Impossible d'exporter ce plan en PDF.");
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportWord() {
    setError('');
    setExportingWord(true);
    try {
      await getWordDownload(withEvidenceSelection(`/haccp/plans/${id}/word`), `haccp-${plan.title.toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, '-').slice(0, 50)}.docx`);
    } catch {
      setError("Impossible d'exporter ce plan en Word.");
    } finally {
      setExportingWord(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Supprimer définitivement "${plan.title}" et tout son contenu (étapes, dangers, CCP, surveillance) ?`)) return;
    try {
      await api.delete(`/haccp/plans/${id}`);
      navigate('/haccp');
    } catch {
      setError('Impossible de supprimer ce plan.');
    }
  }

  async function handleDeleteStep(step) {
    if (!window.confirm(`Supprimer l'étape "${step.name}" et tous ses dangers/CCP ?`)) return;
    try {
      await api.delete(`/haccp/steps/${step.id}`);
      loadPlan();
    } catch {
      setError('Impossible de supprimer cette étape.');
    }
  }

  async function handleDeleteHazard(hazard) {
    if (!window.confirm('Supprimer ce danger et son éventuel point critique ?')) return;
    try {
      await api.delete(`/haccp/hazards/${hazard.id}`);
      loadPlan();
    } catch {
      setError('Impossible de supprimer ce danger.');
    }
  }

  async function handleDeleteCcp(ccp) {
    if (!window.confirm('Supprimer ce point critique et ses relevés de surveillance ?')) return;
    try {
      await api.delete(`/haccp/ccps/${ccp.id}`);
      loadPlan();
    } catch {
      setError('Impossible de supprimer ce point critique.');
    }
  }

  if (loading) {
    return <div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }
  if (error && !plan) {
    return <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>;
  }
  if (!plan) return null;
  const workflow = getHaccpWorkflow(plan);
  const methodStepNumber = Number(stepId);
  const isMethodPage = view === 'method' && HACCP_METHOD_STEPS.some((step) => step.number === methodStepNumber);
  const isStagePage = view === 'stage' && HACCP_WORKFLOW_STAGES.some((stage) => stage.id === stepId);
  const pageMode = isMethodPage ? 'method' : isStagePage ? 'stage' : 'overview';
  const selectedMethodStep = isMethodPage ? methodStepNumber : 1;
  const activeTab = isMethodPage ? getStageForMethodStep(selectedMethodStep) : isStagePage ? stepId : 'dossier';
  const currentStage = HACCP_WORKFLOW_STAGES.find((stage) => stage.id === activeTab);
  const selectedMethodStepData = HACCP_METHOD_STEPS.find((step) => step.number === selectedMethodStep);
  const selectedMethodProgress = methodologyProgress?.steps.find((step) => step.step_number === selectedMethodStep);
  const selectedPrinciple = HACCP_METHOD_PRINCIPLES.find((principle) => principle.number === selectedMethodStepData?.principle);
  const selectedPrincipleProgress = methodologyProgress?.principles.find((principle) => principle.principle_number === selectedMethodStepData?.principle);

  function openStage(stageId) {
    navigate(`/haccp/${id}/stage/${stageId}`);
  }

  function openMethodStep(stepNumber) {
    navigate(`/haccp/${id}/method/${stepNumber}`);
  }

  function openSelectedMethodContent() {
    openStage(getStageForMethodStep(selectedMethodStep));
  }

  return (
    <div>
      <button type="button" onClick={goBack} className="-ml-1 mb-2 flex min-h-[40px] items-center gap-1 px-1 text-sm font-medium text-slate-500 hover:text-slate-700">
        <ArrowLeft size={16} />
        Retour
      </button>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="min-w-0 break-words text-lg font-semibold text-slate-900 sm:text-xl">{plan.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {canManagePlan && <ShareRecordPanel resourceType="haccp_plan" resourceId={plan.id} compact />}
          {canManagePlan ? (
            <select aria-label="Statut du plan" value={plan.status} onChange={handleStatusChange} className="min-h-[40px] rounded-md border border-slate-300 px-2 py-1 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:min-h-0 sm:text-sm">
              {Object.entries(PLAN_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <PlanStatusBadge status={plan.status} />
          )}
          <ExportMenu onExportPdf={handleExportPdf} exportingPdf={exportingPdf} onExportWord={handleExportWord} exportingWord={exportingWord} />
          {canManagePlan && (
            <>
              <button type="button" onClick={() => setIsEditModalOpen(true)} aria-label="Modifier" className="rounded-md p-3 text-slate-500 hover:bg-slate-100 hover:text-primary sm:p-2">
                <Pencil size={16} />
              </button>
              <button type="button" onClick={handleDelete} aria-label="Supprimer" className="rounded-md p-3 text-slate-500 hover:bg-slate-100 hover:text-red-600 sm:p-2">
                <Trash2 size={16} />
              </button>
            </>
          )}
        </div>
      </div>
      {error && <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {plan.status === 'archived' && <p role="status" className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">Ce plan est archivé et consultable en lecture seule.</p>}
      {methodologyError && pageMode !== 'stage' && <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{methodologyError}</p>}

      {pageMode !== 'overview' && (
        <button type="button" onClick={() => navigate(`/haccp/${id}`)} className="mt-3 flex min-h-[40px] items-center gap-1 px-1 text-sm font-medium text-slate-600 hover:text-primary">
          <ArrowLeft size={16} />
          Retour au parcours HACCP
        </button>
      )}

      {pageMode !== 'stage' && <details open={isMethodPage} className="mt-4 rounded-xl border border-primary-100 bg-white p-4 shadow-sm sm:p-5">
        <summary className="flex min-h-[40px] cursor-pointer flex-wrap items-center justify-between gap-2 text-left">
          <span>
            <span className="block text-base font-semibold text-slate-900">Méthode HACCP détaillée</span>
            <span className="mt-0.5 block text-sm text-slate-600">Les 7 principes et les 12 étapes — aide facultative</span>
          </span>
          {methodologyError ? (
            <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-800">Progression indisponible</span>
          ) : methodologyProgress && (
            <span className="rounded-full bg-primary-50 px-3 py-1 text-sm font-medium text-primary">
              {methodologyProgress.validated_steps}/{methodologyProgress.total_steps} validées ({methodologyProgress.progress_percent}%)
            </span>
          )}
        </summary>
      {pageMode === 'overview' && <section aria-label="Parcours chronologique HACCP" className="mt-4 border-t border-slate-200 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Parcours HACCP — 7 principes, 12 étapes</h2>
            <p className="mt-1 text-sm text-slate-600">Les étapes de fabrication restent distinctes de ce parcours méthodologique.</p>
          </div>
        </div>
        <div className="mt-4 space-y-3">
          {HACCP_METHOD_PRINCIPLES.map((principle) => {
            const principleProgress = methodologyProgress?.principles.find((item) => item.principle_number === principle.number);
            return (
              <section key={principle.number} className="rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-800">P{principle.number} · {principle.title}</h3>
                  {principleProgress && (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {HACCP_METHOD_STATUS_LABELS[principleProgress.status]}
                    </span>
                  )}
                </div>
                <ol className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {HACCP_METHOD_STEPS.filter((step) => step.principle === principle.number).map((step) => {
                    const stepProgress = methodologyProgress?.steps.find((item) => item.step_number === step.number);
                    const selected = selectedMethodStep === step.number;
                    return (
                      <li key={step.number}>
                        <button
                          type="button"
                          aria-current={selected ? 'step' : undefined}
                          onClick={() => openMethodStep(step.number)}
                          className={`min-h-[64px] w-full rounded-md border px-3 py-2 text-left ${selected ? 'border-primary bg-primary-50' : 'border-slate-200 hover:border-primary'}`}
                        >
                          <span className="flex items-start justify-between gap-2">
                            <span className="text-sm font-medium text-slate-800">Étape {step.number} · {step.title}</span>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${stepProgress?.locked && !stepProgress.unlocked_by_override ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                              {methodologyError ? 'Indisponible' : stepProgress?.locked && !stepProgress.unlocked_by_override ? 'Verrouillée' : HACCP_METHOD_STATUS_LABELS[stepProgress?.status || 'not_started']}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      </section>}

        {isMethodPage && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
            <p className="text-sm font-medium text-slate-700">Étape {selectedMethodStep} sur {HACCP_METHOD_STEPS.length}</p>
            <div className="flex gap-2">
              <button type="button" disabled={selectedMethodStep === 1} onClick={() => openMethodStep(selectedMethodStep - 1)} className="min-h-[40px] rounded-md border border-slate-300 px-3 text-sm disabled:opacity-50">Précédente</button>
              <button type="button" disabled={selectedMethodStep === HACCP_METHOD_STEPS.length} onClick={() => openMethodStep(selectedMethodStep + 1)} className="min-h-[40px] rounded-md border border-slate-300 px-3 text-sm disabled:opacity-50">Suivante</button>
            </div>
          </div>
        )}

        {selectedMethodStepData && (
          <div className="mt-4 rounded-lg border border-primary-100 bg-primary-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Principe P{selectedMethodStepData.principle} · Étape {selectedMethodStep}</p>
            <h3 className="mt-1 text-sm font-semibold text-slate-900">{selectedMethodStepData.title}</h3>
            <p className="mt-1 text-xs text-slate-600">{selectedPrinciple?.title}{selectedMethodProgress && ` · Statut du principe : ${HACCP_METHOD_STATUS_LABELS[selectedPrincipleProgress?.status || 'not_started']}`}</p>
            {selectedMethodProgress?.locked && !selectedMethodProgress.unlocked_by_override && (
              <p className="mt-2 text-sm text-amber-800">Les étapes précédentes doivent être validées avant de poursuivre.</p>
            )}
            {selectedMethodProgress && !selectedMethodProgress.ready && selectedMethodProgress.missing.length > 0 && (
              <p className="mt-2 text-sm text-slate-700">
                À documenter : {selectedMethodProgress.missing.map((item) => item.replaceAll('_', ' ')).join(', ')}.
              </p>
            )}
            {selectedMethodProgress?.unlocked_by_override && (
              <p className="mt-2 text-xs text-amber-800">Déverrouillage exceptionnel autorisé et tracé.</p>
            )}
            {!selectedMethodProgress && <p role="status" className="mt-2 text-sm text-amber-900">La progression est indisponible ; vous pouvez consulter et compléter les informations de cette étape.</p>}
            <HaccpMethodologyDetails
              plan={plan}
              stepNumber={selectedMethodStep}
              canManage={canManagePlan}
              onSaved={(updated) => {
                setPlan((previous) => ({ ...previous, ...updated }));
                loadMethodologyProgress();
              }}
            />
            <HaccpAiAssistant
              key={`${plan.id}-${selectedMethodStep}`}
              planId={plan.id}
              stepNumber={selectedMethodStep}
              canManage={canManagePlan}
            />
            <button type="button" onClick={openSelectedMethodContent} className="mt-3 min-h-[40px] rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700">
              Ouvrir les données de cette étape
            </button>
            {canManagePlan && selectedMethodProgress && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={selectedMethodProgress.locked || selectedMethodProgress.status === 'validated'} onClick={() => handleMethodStepStatus('in_progress')} className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3 text-sm disabled:opacity-50">En cours</button>
                <button type="button" disabled={selectedMethodProgress.locked || !selectedMethodProgress.ready || selectedMethodProgress.status === 'validated'} onClick={() => handleMethodStepStatus('completed')} className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3 text-sm disabled:opacity-50">Terminer</button>
                <button type="button" disabled={selectedMethodProgress.locked || !selectedMethodProgress.ready || selectedMethodProgress.status === 'validated'} onClick={() => handleMethodStepStatus('validated')} className="min-h-[40px] rounded-md bg-primary px-3 text-sm font-medium text-white disabled:opacity-50">Valider l’étape</button>
              </div>
            )}
            {currentUser?.role === 'admin' && canManagePlan && selectedMethodProgress?.locked && (
              <form onSubmit={handleMethodStepUnlock} className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input value={unlockReason} onChange={(event) => setUnlockReason(event.target.value)} minLength={8} maxLength={1000} required placeholder="Justification du déverrouillage exceptionnel" className="min-h-[40px] min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm" />
                <button type="submit" className="min-h-[40px] rounded-md border border-amber-300 bg-white px-3 text-sm font-medium text-amber-900">Déverrouiller</button>
              </form>
            )}
          </div>
        )}
      </details>}

      {pageMode === 'overview' && <section aria-label="Parcours du plan HACCP" className="mt-4 rounded-xl border border-primary-100 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">Votre plan, en 4 étapes</h2>
        <p className="mt-1 text-sm text-slate-600">Commencez par l’action proposée. Vous pourrez revenir aux autres étapes à tout moment.</p>
        <div className="mt-3 rounded-lg bg-primary-50 p-3">
          <p className="text-sm font-semibold text-slate-900">À faire maintenant</p>
          <p className="mt-1 text-sm text-slate-600">{workflow.next.message}</p>
          <button type="button" onClick={() => openStage(workflow.next.stage)} className="mt-3 min-h-[44px] rounded-md bg-primary px-4 py-2 text-sm font-medium text-white">{workflow.next.label}</button>
          {!canManage && <p className="mt-2 text-xs text-slate-500">La préparation et l’approbation sont réservées aux responsables HACCP. Les relevés restent accessibles selon vos droits.</p>}
        </div>
        <details className="mt-3 text-sm text-slate-600">
          <summary className="min-h-[40px] cursor-pointer py-2 font-medium text-primary">Voir le détail de l’avancement</summary>
          <div className="flex flex-wrap gap-2 pb-2 text-xs">
            <span className="rounded-full bg-slate-100 px-3 py-1">Dossier : {workflow.dossierCompleted}/{workflow.dossierTotal} informations</span>
            <span className="rounded-full bg-slate-100 px-3 py-1">{workflow.hazards} risques · {workflow.undecided} à préciser</span>
            <span className="rounded-full bg-slate-100 px-3 py-1">{workflow.pendingCcps} contrôles à compléter · {workflow.operationalCcps} prêts à suivre</span>
          </div>
        </details>
        <p className="mt-2 text-xs text-slate-500">L’avancement montre les informations saisies, pas une certification de conformité.</p>
      </section>}

      <details className={`mt-4 rounded-xl border border-slate-200 bg-white p-4 ${pageMode === 'overview' || (isStagePage && activeTab === 'dossier') ? '' : 'hidden'}`}>
        <summary className="min-h-[40px] cursor-pointer text-sm font-medium text-slate-700">Photos et preuves (facultatif)</summary>
        <DriveEvidencePanel moduleKey="haccp" recordId={plan.id} readOnly={plan.status === 'archived'} exportSelectionEnabled onExportSelectionChange={onExportSelectionChange} />
      </details>

      {pageMode === 'overview' && <nav aria-label="Étapes du plan HACCP" className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {HACCP_WORKFLOW_STAGES.map((stage, index) => (
          <button key={stage.id} type="button" onClick={() => openStage(stage.id)}
            className={`min-h-[76px] rounded-lg border px-3 py-3 text-left ${workflow.next.stage === stage.id ? 'border-primary bg-primary text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-primary hover:text-primary'}`}>
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${workflow.next.stage === stage.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}>{index + 1}</span>
              {stage.title}
            </span>
            <span className={`mt-2 block text-xs leading-relaxed ${workflow.next.stage === stage.id ? 'text-white/80' : 'text-slate-600'}`}>{stage.description}</span>
          </button>
        ))}
      </nav>}
      {isStagePage && <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Étape {HACCP_WORKFLOW_STAGES.findIndex((stage) => stage.id === activeTab) + 1} sur {HACCP_WORKFLOW_STAGES.length}</p>
        <h2 className="text-base font-semibold text-slate-900">{currentStage.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{currentStage.description}</p>
      </div>}

      {isStagePage && activeTab === 'dossier' && <>
      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4 sm:p-5">
        <div>
          <p className="text-xs text-slate-500">Produit concerné</p>
          <p className="text-sm font-medium text-slate-800">{plan.product_description || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Service concerné</p>
          <p className="text-sm font-medium text-slate-800">{plan.service?.name || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Équipe HACCP</p>
          <p className="text-sm font-medium text-slate-800">{plan.team || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Périmètre</p>
          <p className="text-sm font-medium text-slate-800">{plan.scope || '—'}</p>
        </div>
        {canManagePlan && <button type="button" onClick={() => setIsEditModalOpen(true)} className="min-h-[40px] text-left text-sm font-medium text-primary underline sm:col-span-4">Modifier le produit, le périmètre ou l’équipe</button>}
      </div>

      <HaccpDossierCard plan={plan} canManage={canManagePlan} onSaved={(updated) => {
        setPlan((prev) => ({ ...prev, ...updated }));
        loadMethodologyProgress();
      }} />
      <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-medium text-slate-700">Revue, versions et éléments liés</summary>
      <HaccpReviewCard plan={plan} canManage={canManagePlan} onPlanChanged={(updated) => {
        setPlan((prev) => ({ ...prev, ...updated }));
        loadMethodologyProgress();
      }} />
      <HaccpLinksCard planId={plan.id} canManage={canManagePlan} refreshKey={linksKey} />
      </details>
      </>}

      {isStagePage && activeTab === 'analysis' && (
        <div className="mt-4 space-y-4">
          {plan.steps.length === 0 && (
            <p className="rounded-md border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">
              Aucune étape définie pour l'instant.
            </p>
          )}
          {plan.steps.map((step) => (
            <div key={step.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-400">Étape {step.step_number}</p>
                  <h2 className="text-sm font-semibold text-slate-900">{step.name}</h2>
                  {step.description && <p className="mt-0.5 text-sm text-slate-600">{step.description}</p>}
                </div>
                {canManagePlan && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" onClick={() => setStepModal({ step })} aria-label="Modifier l'étape" className="rounded-md p-3 text-slate-500 hover:bg-slate-100 hover:text-primary sm:p-1.5">
                      <Pencil size={14} />
                    </button>
                    <button type="button" onClick={() => handleDeleteStep(step)} aria-label="Supprimer l'étape" className="rounded-md p-3 text-slate-500 hover:bg-slate-100 hover:text-red-600 sm:p-1.5">
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>

              {canManagePlan && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setHazardModal({ stepId: step.id, laterSteps: plan.steps.filter((s) => s.step_number > step.step_number) })
                    }
                    className="flex min-h-[40px] items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:px-2.5"
                  >
                    <Plus size={14} />
                    Ajouter un danger
                  </button>
                </div>
              )}

              {canManagePlan && (
                <details className="mt-3">
                  <summary className="min-h-[40px] cursor-pointer text-xs font-medium text-primary">Besoin d’aide pour identifier les dangers ?</summary>
                  <AiHazardSuggestion stepId={step.id} onAdded={loadPlan} />
                </details>
              )}

              {step.hazards.length > 0 && (
                <div className="mt-3 space-y-2">
                  {step.hazards.map((hazard) => (
                    <HazardCard
                      key={hazard.id}
                      hazard={hazard}
                      canManage={canManagePlan}
                      onEditHazard={(h) =>
                        setHazardModal({
                          stepId: step.id,
                          hazard: h,
                          laterSteps: plan.steps.filter((s) => s.step_number > step.step_number),
                        })
                      }
                      onDeleteHazard={handleDeleteHazard}
                      onAddCcp={openCcpEditor}
                      onEditCcp={(ccp) => setCcpModal({ hazardId: hazard.id, ccp, hazard })}
                      onDeleteCcp={handleDeleteCcp}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}

          {canManagePlan && (
            <button
              type="button"
              onClick={() => setStepModal({ new: true })}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 py-4 text-sm font-medium text-slate-500 hover:border-primary hover:text-primary"
            >
              <Plus size={16} />
              Ajouter une étape du procédé
            </button>
          )}
        </div>
      )}
      {isStagePage && (activeTab === 'ccps' || activeTab === 'surveillance') && (
        <SurveillanceTab
          key={`${plan.id}-${activeTab}`}
          plan={plan}
          mode={activeTab}
          initialCcpId={focusedCcpId}
          onPrepare={(ccpId = '') => {
            setFocusedCcpId(ccpId);
            openStage('ccps');
          }}
          onAnalyze={() => openStage('analysis')}
          users={users}
          services={services}
          priorityDelays={priorityDelays}
          canManage={canManage}
          canManagePlan={canManagePlan}
          onCapaCreated={refreshPlan}
          onReadingSaved={refreshPlan}
          onOpenCcpEditor={openCcpEditor}
          onOpenHazardEditor={(hazard, suggestion) => {
            const step = plan.steps.find((item) => item.hazards.some((itemHazard) => itemHazard.id === hazard.id));
            setHazardModal({ stepId: step.id, hazard, suggestion, laterSteps: plan.steps.filter((item) => item.step_number > step.step_number) });
          }}
        />
      )}

      {pageMode !== 'method' && <details className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-medium text-slate-600">Comprendre le fonctionnement HACCP</summary>
        <PageGuide id="haccpDetail" />
      </details>}

      {isEditModalOpen && (
        <EditPlanModal
          plan={plan}
          services={services}
          onClose={() => setIsEditModalOpen(false)}
          onUpdated={(data) => {
            setPlan((prev) => ({ ...prev, ...data }));
            setIsEditModalOpen(false);
            loadMethodologyProgress();
          }}
        />
      )}

      {stepModal && (
        <StepFormModal
          planId={plan.id}
          step={stepModal.step}
          onClose={() => setStepModal(null)}
          onSaved={() => {
            setStepModal(null);
            loadPlan();
          }}
        />
      )}

      {hazardModal && (
        <HazardFormModal
          stepId={hazardModal.stepId}
          hazard={hazardModal.hazard}
          suggestion={hazardModal.suggestion}
          laterSteps={hazardModal.laterSteps}
          stepName={plan.steps.find((step) => step.id === hazardModal.stepId)?.name}
          preparingCcp={hazardModal.preparingCcp}
          ccpSuggestion={hazardModal.pendingCcp?.suggestion}
          initialCcpDraft={hazardModal.pendingCcp?.initialDraft}
          users={users}
          suggestedNumber={nextCcpNumber(plan.steps)}
          onClose={() => {
            setHazardModal(null);
            refreshPlan();
          }}
          onProgress={(updated) => {
            setPlan((previous) => ({
              ...previous,
              steps: previous.steps.map((step) => step.id !== hazardModal.stepId ? step : {
                ...step, hazards: step.hazards.some((hazard) => hazard.id === updated.id)
                  ? step.hazards.map((hazard) => hazard.id === updated.id ? { ...hazard, ...updated } : hazard)
                  : [...step.hazards, updated],
              }),
            }));
          }}
          onSaved={() => {
            setHazardModal(null);
            refreshPlan();
          }}
        />
      )}

      {ccpModal && (
        <CcpFormModal
          hazardId={ccpModal.hazardId}
          hazard={ccpModal.hazard}
          ccp={ccpModal.ccp}
          users={users}
          suggestedNumber={nextCcpNumber(plan.steps)}
          stepName={plan.steps.find((step) => step.hazards.some((hazard) => hazard.id === ccpModal.hazardId))?.name}
          onClose={() => setCcpModal(null)}
          onSaved={() => {
            setCcpModal(null);
            loadPlan();
          }}
          suggestion={ccpModal.suggestion}
          initialDraft={ccpModal.initialDraft}
          onReviewDecision={(initialDraft) => {
            openCcpEditor(ccpModal.hazard, ccpModal.suggestion, ccpModal.focusField, initialDraft);
            setCcpModal(null);
          }}
          focusField={ccpModal.focusField}
        />
      )}
    </div>
  );
}
