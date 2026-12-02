import { useEffect, useState } from 'react';
import { Check, Loader2, MessageSquare, Sparkles, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { generateAi } from '../../lib/aiGenerations.js';
import { withAiModule } from '../../lib/aiModules.jsx';

const DECISION_LABELS = {
  proposed: 'Proposée',
  accepted: 'Acceptée',
  modified: 'Modifiée',
  rejected: 'Rejetée',
};

function HaccpAiAssistant({ planId, stepNumber, canManage }) {
  const endpoint = `/haccp/plans/${planId}/assistant/${stepNumber}`;
  const [history, setHistory] = useState([]);
  const [question, setQuestion] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [savingDecision, setSavingDecision] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [appliedDraft, setAppliedDraft] = useState(null);

  useEffect(() => {
    let active = true;
    setLoadingHistory(true);
    setHistory([]);
    setError('');
    api.get(`${endpoint}/history`)
      .then(({ data }) => {
        if (active) setHistory(data);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error || 'Impossible de charger l’historique IA.');
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => { active = false; };
  }, [endpoint]);

  if (!canManage) {
    return (
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="Assistante IA">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><MessageSquare size={16} /> Assistante IA</h4>
        <p className="mt-2 text-sm text-slate-600">L’assistante est réservée aux responsables HACCP. Les fonctions de consultation du plan restent disponibles.</p>
      </section>
    );
  }

  function updateSuggestion(generationId, suggestionIndex, changes) {
    setHistory((previous) => previous.map((entry) => entry.generation_id !== generationId ? entry : {
      ...entry,
      suggestions: entry.suggestions.map((suggestion, index) => index === suggestionIndex ? { ...suggestion, ...changes } : suggestion),
    }));
  }

  async function recordDecision(entry, suggestionIndex, status, appliedText) {
    const key = `${entry.generation_id}:${suggestionIndex}`;
    setSavingDecision(key);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(`${endpoint}/decisions`, {
        generation_id: entry.generation_id,
        suggestion_index: suggestionIndex,
        status,
        ...(appliedText ? { applied_text: appliedText } : {}),
      });
      updateSuggestion(entry.generation_id, suggestionIndex, {
        status: data.status,
        applied_text: data.applied_text,
        decision_history: [
          ...(entry.suggestions[suggestionIndex].decision_history || []),
          data,
        ],
      });
      setNotice(status === 'accepted'
        ? 'Suggestion appliquée au brouillon de discussion. Elle n’est pas encore enregistrée dans le plan.'
        : status === 'modified'
          ? 'Modification tracée. Enregistrez ensuite le contenu dans le formulaire HACCP correspondant.'
          : 'Suggestion rejetée et décision tracée.');
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible d’enregistrer cette décision.');
      throw err;
    } finally {
      setSavingDecision('');
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const submittedQuestion = question.trim();
    if (!submittedQuestion || generating) return;
    setError('');
    setNotice('');
    setGenerating(true);
    try {
      const { data, headers } = await generateAi(endpoint, { question: submittedQuestion }, true);
      const entry = {
        generation_id: headers['x-ai-generation-id'],
        question: submittedQuestion,
        answer: data.answer,
        uncertainty: data.uncertainty,
        prompt_version: data.prompt_version,
        created_at: new Date().toISOString(),
        suggestions: data.suggestions.map((suggestion) => ({ ...suggestion, status: 'proposed', decision_history: [] })),
      };
      if (!entry.generation_id) throw new Error('La réponse IA a été reçue sans identifiant de traçabilité.');
      setHistory((previous) => [...previous, entry].slice(-20));
      setQuestion('');
      setAppliedDraft(null);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Impossible de contacter l’assistante HACCP.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleApply(entry, suggestionIndex, suggestion) {
    try {
      await recordDecision(entry, suggestionIndex, 'accepted', suggestion.text);
      setAppliedDraft({ generationId: entry.generation_id, suggestionIndex, originalText: suggestion.text });
      setQuestion(suggestion.text);
    } catch {
      // The visible error is set by recordDecision.
    }
  }

  async function handleReject(entry, suggestionIndex) {
    try {
      await recordDecision(entry, suggestionIndex, 'rejected');
    } catch {
      // The visible error is set by recordDecision.
    }
  }

  async function handleSaveModification() {
    if (!appliedDraft || question.trim() === appliedDraft.originalText || !question.trim()) return;
    const entry = history.find((item) => item.generation_id === appliedDraft.generationId);
    if (!entry) return;
    try {
      await recordDecision(entry, appliedDraft.suggestionIndex, 'modified', question.trim());
      setAppliedDraft(null);
    } catch {
      // The visible error is set by recordDecision.
    }
  }

  return (
    <section className="mt-4 rounded-xl border border-purple-200 bg-white p-4 shadow-sm sm:p-5" aria-label={`Assistante IA, étape ${stepNumber}`}>
      <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Sparkles size={16} className="text-purple-700" /> Assistante IA</h4>
      <p className="mt-1 text-xs text-slate-600">Contexte limité aux informations HACCP nécessaires de cette étape et des étapes précédentes. Les réponses et décisions sont conservées. Aucune suggestion ne modifie seule le plan.</p>

      {error && <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      <form onSubmit={handleSubmit} className="mt-3 space-y-2">
        <label className="block text-sm font-medium text-slate-700" htmlFor={`haccp-ai-question-${stepNumber}`}>Votre question</label>
        <textarea
          id={`haccp-ai-question-${stepNumber}`}
          value={question}
          maxLength={1500}
          onChange={(event) => setQuestion(event.target.value)}
          rows={3}
          placeholder="Posez une question sur cette étape ou demandez une suggestion à examiner."
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={generating || !question.trim()} className="flex min-h-[40px] items-center gap-2 rounded-md bg-purple-700 px-3 text-sm font-medium text-white disabled:opacity-50">
            {generating ? <Loader2 size={16} className="animate-spin" /> : <MessageSquare size={16} />}
            {generating ? 'Réponse en cours...' : 'Envoyer à l’assistante'}
          </button>
          {appliedDraft && question.trim() !== appliedDraft.originalText && (
            <button type="button" disabled={Boolean(savingDecision)} onClick={handleSaveModification} className="min-h-[40px] rounded-md border border-amber-300 px-3 text-sm font-medium text-amber-900 disabled:opacity-50">
              Tracer comme modifiée
            </button>
          )}
        </div>
        {appliedDraft && <p className="text-xs text-slate-500">Le texte est dans le brouillon de discussion uniquement. Copiez-le dans le formulaire de l’étape et enregistrez-le explicitement dans le plan.</p>}
      </form>

      {loadingHistory && <p className="mt-3 text-sm text-slate-500">Chargement de l’historique...</p>}
      {!loadingHistory && history.length === 0 && <p className="mt-3 text-sm text-slate-500">Aucun échange enregistré pour cette étape.</p>}
      <div className="mt-4 space-y-4">
        {history.map((entry) => (
          <article key={entry.generation_id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-500">Vous · {new Date(entry.created_at).toLocaleString('fr-FR')}</p>
            <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-slate-800">{entry.question}</p>
            <p className="mt-3 text-xs font-semibold text-purple-700">Réponse générée par l’assistante IA</p>
            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-800">{entry.answer}</p>
            <p className="mt-2 text-xs text-amber-800"><strong>Incertitudes :</strong> {entry.uncertainty}</p>
            <p className="mt-1 text-[11px] text-slate-500">Prompt {entry.prompt_version}</p>
            {entry.suggestions.map((suggestion, suggestionIndex) => {
              const decisionKey = `${entry.generation_id}:${suggestionIndex}`;
              const busy = savingDecision === decisionKey;
              return (
                <section key={suggestionIndex} className="mt-3 rounded-md border border-purple-100 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-sm font-semibold text-slate-800">{suggestion.title} <span className="font-normal text-purple-700">· suggestion IA</span></h5>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{DECISION_LABELS[suggestion.status] || DECISION_LABELS.proposed}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{suggestion.text}</p>
                  <p className="mt-2 text-xs text-slate-600"><strong>Logique :</strong> {suggestion.rationale}</p>
                  <p className="mt-1 text-xs text-amber-800"><strong>Incertitude :</strong> {suggestion.uncertainty}</p>
                  <p className="mt-1 text-xs text-slate-500"><strong>Source :</strong> {suggestion.source_guidance}</p>
                  {suggestion.status === 'proposed' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" disabled={Boolean(savingDecision)} onClick={() => handleApply(entry, suggestionIndex, suggestion)} className="flex min-h-[38px] items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-white disabled:opacity-50">
                        {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Appliquer la suggestion
                      </button>
                      <button type="button" disabled={Boolean(savingDecision)} onClick={() => handleReject(entry, suggestionIndex)} className="flex min-h-[38px] items-center gap-1 rounded-md border border-slate-300 px-3 text-xs font-medium text-slate-700 disabled:opacity-50">
                        {busy ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />} Rejeter
                      </button>
                    </div>
                  )}
                  {suggestion.decision_history?.length > 0 && (
                    <ul className="mt-3 space-y-1 border-t border-slate-100 pt-2">
                      {suggestion.decision_history.map((decision, decisionIndex) => (
                        <li key={`${decision.created_at}-${decisionIndex}`} className="text-[11px] text-slate-500">
                          {DECISION_LABELS[decision.status]} · {new Date(decision.created_at).toLocaleString('fr-FR')} · {decision.user_label || 'Vous'}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </article>
        ))}
      </div>
    </section>
  );
}

export default withAiModule('haccp', HaccpAiAssistant);
