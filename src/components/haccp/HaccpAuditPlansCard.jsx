import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Link2 } from 'lucide-react';
import { api } from '../../lib/api.js';

export default function HaccpAuditPlansCard({ auditId }) {
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setPlans(null);
    setError(false);
    api.get(`/audits/${auditId}/haccp-plans`)
      .then(({ data }) => { if (active) { setPlans(data); setError(false); } })
      .catch(() => { if (active) { setPlans([]); setError(true); } });
    return () => { active = false; };
  }, [auditId]);

  if (error) {
    return <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">Impossible de récupérer les plans HACCP liés à cet audit.</p>;
  }
  if (!plans?.length) return null;

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Link2 size={15} className="text-slate-400" />
        Plans HACCP liés
      </h2>
      <ul className="mt-2 space-y-1.5">
        {plans.map((plan) => (
          <li key={plan.id} className="rounded-md border border-slate-200 px-3 py-2 text-sm">
            <Link to={plan.href} className="text-primary hover:underline">{plan.title}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
