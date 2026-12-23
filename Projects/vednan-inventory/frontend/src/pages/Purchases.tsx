/** The one place to record what was bought, for every register. */
import { REGISTERS } from '@vednan/shared';
import { ArrowLeft, ShieldX } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PurchaseForm } from '../components/forms/PurchaseForm.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { PageHeader } from '../components/ui/list.tsx';
import { useCan } from '../lib/session.tsx';

export function PurchasesPage() {
  const navigate = useNavigate();
  const { canRecord } = useCan();
  const [sp] = useSearchParams();
  const registers = REGISTERS.filter(canRecord);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={
          <Link to="/app/registers" className="text-muted hover:text-base-content mb-2 inline-flex items-center gap-1 text-sm">
            <ArrowLeft className="size-4" /> Registers
          </Link>
        }
        title="Purchases"
        sub="Record what was bought and how it was paid."
      />
      {registers.length ? (
        <PurchaseForm
          registers={registers}
          start={{ register: sp.get('register'), supplierId: sp.get('supplier'), amountOnly: sp.get('as') === 'amount' }}
          onSaved={(inv) => navigate(`/app/registers/${inv.id}`, { state: { created: true } })}
        />
      ) : (
        <EmptyState icon={ShieldX} title="Not available for your role" text="Ask an administrator if you need to record purchases." />
      )}
    </div>
  );
}
