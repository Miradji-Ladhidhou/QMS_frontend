import { useSearchParams } from 'react-router-dom';
import DocumentRegisters from '../components/DocumentRegisters.jsx';
import PageGuide from '../components/PageGuide.jsx';

// Module séparé de la bibliothèque documentaire (anciennement onglet "Registres" de
// /documents, voir Documents.jsx qui redirige encore les vieux liens ?tab=registers) :
// le registre sélectionné reste dans l'URL (?register_id=...) pour que les liens du
// planning et les favoris pointent directement sur le bon registre.
export default function Registers() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedRegisterId = searchParams.get('register_id') || null;

  function handleSelectRegisterId(id) {
    const nextParams = new URLSearchParams(searchParams);
    if (id) nextParams.set('register_id', id);
    else nextParams.delete('register_id');
    setSearchParams(nextParams);
  }

  return (
    <div>
      <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">Registres</h1>
      <PageGuide id="registers" />
      <div className="mt-4">
        <DocumentRegisters selectedRegisterId={selectedRegisterId} onSelectRegisterId={handleSelectRegisterId} />
      </div>
    </div>
  );
}
