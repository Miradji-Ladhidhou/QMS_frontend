import { useEffect, useState } from 'react';
import { Calendar, Copy, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { api } from '../lib/api.js';

function createFeedUrl(token) {
  const apiBase = api.defaults.baseURL;
  if (!apiBase) throw new Error("L'adresse de l'API n'est pas configurée.");
  const apiOrigin = new URL(apiBase).origin;
  return new URL(`/api/calendar-feed/${token}.ics`, apiOrigin).toString();
}

export default function CalendarFeedPanel() {
  const [enabled, setEnabled] = useState(false);
  const [feedUrl, setFeedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/calendar-feed/status')
      .then(({ data }) => {
        if (active) setEnabled(data.enabled);
      })
      .catch(() => {
        if (active) setError('Impossible de vérifier le lien de calendrier.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function showFeedUrl() {
    setWorking(true);
    setError('');
    setCopied(false);
    try {
      const { data } = await api.post('/calendar-feed/link');
      setFeedUrl(createFeedUrl(data.token));
      setEnabled(true);
    } catch (requestError) {
      setError(requestError.response?.data?.error || requestError.message || 'Impossible de récupérer le lien calendrier.');
    } finally {
      setWorking(false);
    }
  }

  async function rotateFeedUrl() {
    if (!window.confirm('Le lien actuel cessera de fonctionner dans Google Agenda ou Outlook. Continuer ?')) return;
    setWorking(true);
    setError('');
    setCopied(false);
    try {
      const { data } = await api.post('/calendar-feed/rotate');
      setFeedUrl(createFeedUrl(data.token));
      setEnabled(true);
    } catch (requestError) {
      setError(requestError.response?.data?.error || requestError.message || 'Impossible de renouveler le lien calendrier.');
    } finally {
      setWorking(false);
    }
  }

  async function revokeFeed() {
    if (!window.confirm('Révoquer ce lien arrêtera la synchronisation avec les calendriers externes. Continuer ?')) return;
    setWorking(true);
    setError('');
    try {
      await api.delete('/calendar-feed/link');
      setFeedUrl('');
      setEnabled(false);
      setCopied(false);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Impossible de révoquer le lien calendrier.');
    } finally {
      setWorking(false);
    }
  }

  async function copyFeedUrl() {
    setError('');
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopied(true);
    } catch {
      setError('Impossible de copier le lien. Sélectionnez-le puis copiez-le manuellement.');
    }
  }

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="calendar-feed-title">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Calendar size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="calendar-feed-title" className="text-sm font-semibold text-slate-900">Google Agenda et Outlook</h2>
          <p className="mt-1 text-sm text-slate-600">
            Abonnez votre calendrier aux tâches qui vous sont assignées ou que vous avez créées. Les changements faits ici sont
            synchronisés en lecture seule ; les autres échéances qualité restent dans QMS.
          </p>
        </div>
        {enabled && <ShieldCheck size={18} className="mt-1 shrink-0 text-emerald-600" aria-label="Abonnement activé" />}
      </div>

      {error && <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={showFeedUrl}
          disabled={loading || working}
          className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
        >
          {working ? 'Chargement…' : enabled ? 'Afficher le lien d’abonnement' : 'Activer la synchronisation'}
        </button>
        {feedUrl && (
          <button
            type="button"
            onClick={rotateFeedUrl}
            disabled={working}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={15} />
            Renouveler le lien
          </button>
        )}
        {enabled && (
          <button
            type="button"
            onClick={revokeFeed}
            disabled={working}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <X size={15} />
            Révoquer
          </button>
        )}
      </div>

      {feedUrl && (
        <div className="mt-4">
          <label htmlFor="calendar-feed-url" className="mb-1 block text-xs font-medium text-slate-600">Lien privé d’abonnement</label>
          <div className="flex gap-2">
            <input
              id="calendar-feed-url"
              type="url"
              readOnly
              value={feedUrl}
              onFocus={(event) => event.target.select()}
              className="min-w-0 flex-1 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700"
            />
            <button
              type="button"
              onClick={copyFeedUrl}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Copy size={15} />
              {copied ? 'Copié' : 'Copier'}
            </button>
          </div>
          <p className="mt-2 text-xs text-amber-700">Ce lien donne accès à vos tâches : gardez-le privé. Le calendrier externe peut mettre un délai à actualiser les changements.</p>
          <ol className="mt-3 list-inside list-decimal space-y-1 text-xs text-slate-600">
            <li>Google Agenda : « Autres agendas » → « À partir de l’URL ».</li>
            <li>Outlook : « Ajouter un calendrier » → « S’abonner à partir du web ».</li>
            <li>Collez le lien privé ci-dessus. Pour couper l’accès, utilisez « Révoquer ».</li>
          </ol>
        </div>
      )}
    </section>
  );
}
