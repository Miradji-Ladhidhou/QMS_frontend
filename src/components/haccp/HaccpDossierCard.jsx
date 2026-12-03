import { useState } from 'react';
import { FileCheck2, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import AutoTextarea from '../AutoTextarea.jsx';
import { HACCP_DOSSIER_FIELDS as FIELDS, hasFlowDiagramConfirmation, hasProductCharacteristics } from '../../lib/haccpWorkflow.js';
import { isDocumentedControlDecision } from '../../lib/haccpStatus.js';

const GROUPS = [
  { title: '1. Décrire le produit et les étapes', fields: FIELDS.slice(0, 6) },
  { title: '2. Ajouter les preuves de sécurité', fields: FIELDS.slice(6, 8) },
  { title: '3. Si aucun point critique (CCP) n’est retenu', fields: FIELDS.slice(8) },
];

export default function HaccpDossierCard({ plan, canManage, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const completed = FIELDS.slice(0, 8).filter(([field]) => {
    if (field === 'product_characteristics') return hasProductCharacteristics(plan);
    if (field === 'flow_diagram_verification') return hasFlowDiagramConfirmation(plan);
    return Boolean(plan[field]?.trim());
  }).length;
  const hazards = plan.steps?.flatMap((step) => step.hazards || []) || [];
  const noCcpConclusionApplicable = hazards.length > 0 &&
    hazards.every(isDocumentedControlDecision) &&
    !hazards.some((hazard) => hazard.control_type === 'process_change' || hazard.control_type === 'ccp');

  function getDisplayValue(field) {
    if (field === 'product_characteristics' && !plan[field]) {
      return [
        ['Composition', plan.product_composition],
        ['Conditionnement', plan.product_packaging],
        ['Durée de conservation', plan.product_shelf_life],
        ['Stockage', plan.product_storage_conditions],
      ].filter(([, value]) => value?.trim()).map(([label, value]) => `${label} : ${value}`).join('\n');
    }
    if (field === 'flow_diagram_verification' && !plan[field]) {
      return [
        ['Date', plan.flow_diagram_confirmed_at],
        ['Participants', plan.flow_diagram_confirmation_participants],
        ['Écarts', plan.flow_diagram_deviations],
      ].filter(([, value]) => value?.trim()).map(([label, value]) => `${label} : ${value}`).join('\n');
    }
    return plan[field];
  }

  function openEditor() {
    setForm(Object.fromEntries(FIELDS.map(([field]) => [field, plan[field] || ''])));
    setError('');
    setEditing(true);
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data } = await api.patch(`/haccp/plans/${plan.id}`, form);
      onSaved(data);
      setEditing(false);
    } catch (err) {
      setError(err.response?.data?.error || "Impossible d'enregistrer le dossier HACCP.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FileCheck2 size={16} /> Informations du dossier
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {completed}/8 informations renseignées
          </p>
          {noCcpConclusionApplicable && (
            <p className={`mt-1 text-xs ${plan.no_ccp_justification?.trim() ? 'text-emerald-700' : 'text-amber-700'}`}>
              Conclusion sans CCP : {plan.no_ccp_justification?.trim() ? 'renseignée' : 'à documenter'}
            </p>
          )}
        </div>
        {canManage && <button type="button" onClick={openEditor} className="min-h-[40px] rounded-md border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50">Renseigner les informations</button>}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium text-slate-700">Voir les informations enregistrées</summary>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {FIELDS.map(([field, label]) => (
            <div key={field}>
              <dt className="text-xs font-semibold text-slate-500">{label}</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words text-slate-700">{getDisplayValue(field) || 'Non documenté'}</dd>
            </div>
          ))}
        </dl>
      </details>
      <details className="mt-3 text-xs text-slate-500">
        <summary className="cursor-pointer font-medium text-slate-600">Pourquoi ajouter des preuves ?</summary>
        <p className="mt-2">Les preuves montrent que les contrôles peuvent réduire les risques et qu’ils sont bien appliqués. Revoyez aussi le plan après un changement ou à l’échéance prévue.</p>
      </details>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-xl bg-white p-5 sm:max-w-2xl sm:rounded-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Renseigner les informations du dossier</h2>
              <button type="button" disabled={saving} onClick={() => setEditing(false)} aria-label="Fermer le dossier" className="p-2 text-slate-500"><X size={20} /></button>
            </div>
            <form onSubmit={save} className="space-y-4">
              {GROUPS.map((group) => (
                <details key={group.title} open={group.title === GROUPS[0].title} className="rounded-lg border border-slate-200 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-slate-900">{group.title}</summary>
                  <fieldset className="mt-4 space-y-4">
                    <legend className="sr-only">{group.title}</legend>
                    {group.fields.map(([field, label, help]) => (
                      <label key={field} className="block text-sm font-medium text-slate-700">
                        {label}
                        <AutoTextarea rows={2} value={form[field]} onChange={(event) => setForm((previous) => ({ ...previous, [field]: event.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-primary" />
                        <span className="mt-1 block text-xs font-normal text-slate-500">{help}</span>
                      </label>
                    ))}
                  </fieldset>
                </details>
              ))}
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
              <button type="submit" disabled={saving} className="min-h-[44px] w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{saving ? 'Enregistrement...' : 'Enregistrer le dossier'}</button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
