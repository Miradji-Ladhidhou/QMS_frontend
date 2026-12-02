import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import AutoTextarea from '../AutoTextarea.jsx';

const FIELD_CLASS = 'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary';
const EMPTY_MEMBER = { name: '', role: '', competencies: '', is_responsible: false };

function TextField({ label, value, onChange, rows = 2, disabled = false }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <AutoTextarea disabled={disabled} rows={rows} value={value || ''} onChange={(event) => onChange(event.target.value)} className={`${FIELD_CLASS} font-normal disabled:bg-slate-50 disabled:text-slate-500`} />
    </label>
  );
}

export default function HaccpMethodologyDetails({ plan, stepNumber, canManage, onSaved }) {
  const [members, setMembers] = useState(Array.isArray(plan.team_members) ? plan.team_members : []);
  const [fields, setFields] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setMembers(Array.isArray(plan.team_members) ? plan.team_members : []);
    setFields({
      product_composition: plan.product_composition || '',
      product_packaging: plan.product_packaging || '',
      product_shelf_life: plan.product_shelf_life || '',
      product_storage_conditions: plan.product_storage_conditions || '',
      flow_diagram_confirmed_at: plan.flow_diagram_confirmed_at || '',
      flow_diagram_confirmation_participants: plan.flow_diagram_confirmation_participants || '',
      flow_diagram_deviations: plan.flow_diagram_deviations || '',
    });
  }, [plan]);

  if (![1, 2, 5].includes(stepNumber)) return null;

  function updateField(name, value) {
    setFields((previous) => ({ ...previous, [name]: value }));
  }

  function updateMember(index, name, value) {
    setMembers((previous) => previous.map((member, memberIndex) =>
      memberIndex === index ? { ...member, [name]: value } : member
    ));
  }

  async function save(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    const data = stepNumber === 1
      ? { team_members: members }
      : stepNumber === 2
        ? Object.fromEntries(Object.entries(fields).filter(([key]) => key.startsWith('product_')))
        : Object.fromEntries(Object.entries(fields).filter(([key]) => key.startsWith('flow_diagram_')));

    try {
      const { data: updated } = await api.patch(`/haccp/plans/${plan.id}`, data);
      onSaved(updated);
      setNotice('Informations enregistrées. La validation de l’étape reste une action séparée.');
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible d’enregistrer ces informations.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-4 rounded-xl border border-primary-100 bg-white p-4 shadow-sm sm:p-5" aria-label={`Détails de l’étape ${stepNumber}`}>
      <h4 className="text-sm font-semibold text-slate-900">
        {stepNumber === 1 ? 'Composition de l’équipe HACCP' : stepNumber === 2 ? 'Caractéristiques détaillées du produit' : 'Confirmation du diagramme sur site'}
      </h4>
      {stepNumber === 1 && (
        <div className="mt-3 space-y-3">
          {members.length === 0 && <p className="text-sm text-slate-500">Aucun membre détaillé. L’équipe existante reste conservée dans le dossier.</p>}
          {members.map((member, index) => (
            <fieldset key={index} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
              <legend className="px-1 text-xs font-medium text-slate-500">Membre {index + 1}</legend>
              <TextField disabled={!canManage} label="Nom" value={member.name} onChange={(value) => updateMember(index, 'name', value)} />
              <TextField disabled={!canManage} label="Fonction" value={member.role} onChange={(value) => updateMember(index, 'role', value)} />
              <div className="sm:col-span-2">
                <TextField disabled={!canManage} label="Compétences" value={member.competencies} onChange={(value) => updateMember(index, 'competencies', value)} />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                <input type="checkbox" disabled={!canManage} checked={Boolean(member.is_responsible)} onChange={(event) => updateMember(index, 'is_responsible', event.target.checked)} />
                Responsable de l’équipe
              </label>
              {canManage && (
                <button type="button" onClick={() => setMembers((previous) => previous.filter((_, memberIndex) => memberIndex !== index))} className="min-h-[40px] justify-self-start text-sm text-red-700 sm:col-span-2">
                  Retirer ce membre
                </button>
              )}
            </fieldset>
          ))}
          {canManage && (
            <button type="button" onClick={() => setMembers((previous) => [...previous, { ...EMPTY_MEMBER }])} className="min-h-[40px] rounded-md border border-slate-300 px-3 text-sm text-slate-700">
              Ajouter un membre
            </button>
          )}
        </div>
      )}
      {stepNumber === 2 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <TextField disabled={!canManage} label="Composition" value={fields.product_composition} onChange={(value) => updateField('product_composition', value)} />
          <TextField disabled={!canManage} label="Conditionnement" value={fields.product_packaging} onChange={(value) => updateField('product_packaging', value)} />
          <TextField disabled={!canManage} label="Durée de vie (DLC/DDM)" value={fields.product_shelf_life} onChange={(value) => updateField('product_shelf_life', value)} />
          <TextField disabled={!canManage} label="Conditions de stockage" value={fields.product_storage_conditions} onChange={(value) => updateField('product_storage_conditions', value)} />
        </div>
      )}
      {stepNumber === 5 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Date de confirmation
            <input type="date" disabled={!canManage} value={fields.flow_diagram_confirmed_at} onChange={(event) => updateField('flow_diagram_confirmed_at', event.target.value)} className={`${FIELD_CLASS} disabled:bg-slate-50 disabled:text-slate-500`} />
          </label>
          <div className="sm:col-span-2">
            <TextField disabled={!canManage} label="Participants" value={fields.flow_diagram_confirmation_participants} onChange={(value) => updateField('flow_diagram_confirmation_participants', value)} />
          </div>
          <div className="sm:col-span-2">
            <TextField disabled={!canManage} label="Écarts constatés ou confirmation de leur absence" value={fields.flow_diagram_deviations} onChange={(value) => updateField('flow_diagram_deviations', value)} />
          </div>
        </div>
      )}
      {!canManage && <p className="mt-3 text-xs text-slate-500">Consultation seule : la modification est réservée aux responsables HACCP.</p>}
      {canManage && (
        <form onSubmit={save} className="mt-4">
          {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
          {notice && <p role="status" className="mb-3 text-sm text-emerald-700">{notice}</p>}
          <button type="submit" disabled={saving} className="min-h-[40px] rounded-md bg-primary px-4 text-sm font-medium text-white disabled:opacity-60">
            {saving ? 'Enregistrement...' : 'Enregistrer ces informations'}
          </button>
        </form>
      )}
    </section>
  );
}
