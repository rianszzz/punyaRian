import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getData } from '../../data';
import { deleteAccount, errorText, signOut, withdrawContributions, type Me } from '../../data/api';
import { session } from '../../data/session';
import { ArrowIcon } from '../../ui/icons';
import { useSession } from '../../ui/useSession';
import { GoogleButton } from '../community/GoogleButton';

type Outcome = { ok: boolean; text: string };

/** A button that asks in the page before it runs. */
function Confirm({
  trigger,
  className,
  question,
  yes,
  busy,
  disabled,
  onYes,
}: {
  trigger: ReactNode;
  className: string;
  question: ReactNode;
  yes: string;
  busy: boolean;
  disabled: boolean;
  onYes: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const open = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const was = useRef(false);

  // Focus follows the swap: to "Batal" (the safe choice), then back to the button.
  useEffect(() => {
    if (asking) {
      cancel.current?.focus();
      cancel.current?.scrollIntoView?.({ block: 'nearest' });
    } else if (was.current) {
      open.current?.focus();
    }
    was.current = asking;
  }, [asking]);

  if (!asking) {
    return (
      <button ref={open} type="button" className={className} disabled={disabled} onClick={() => setAsking(true)}>
        {trigger}
      </button>
    );
  }
  return (
    <div
      className="settings-confirm"
      role="group"
      aria-label={yes}
      onKeyDown={(event) => event.key === 'Escape' && !busy && setAsking(false)}
    >
      <p>{question}</p>
      <button
        type="button"
        className="button-primary"
        disabled={disabled}
        onClick={() => void onYes().then(() => setAsking(false))}
      >
        {busy ? 'Memproses…' : yes}
      </button>
      <button ref={cancel} type="button" className="button-secondary" disabled={busy} onClick={() => setAsking(false)}>
        Batal
      </button>
    </div>
  );
}

function SignedIn({ me, onOutcome }: { me: Me; onOutcome: (outcome: Outcome | null) => void }) {
  const [busy, setBusy] = useState<'out' | 'withdraw' | 'delete' | null>(null);

  async function run(kind: NonNullable<typeof busy>, action: () => Promise<string>, failure: string) {
    setBusy(kind);
    onOutcome(null);
    try {
      onOutcome({ ok: true, text: await action() });
    } catch (reason) {
      session.check(reason);
      onOutcome({ ok: false, text: `${failure} ${errorText(reason)}` });
    }
    setBusy(null);
  }

  const leave = () =>
    run(
      'out',
      async () => {
        await signOut();
        session.end();
        return 'Sudah keluar.';
      },
      'Belum keluar.',
    );

  const withdraw = () =>
    run(
      'withdraw',
      async () => {
        const { deletedContributions } = await withdrawContributions();
        await getData().store.setConsent('share', false);
        return `Kontribusimu dihapus dari server: ${deletedContributions} baris.`;
      },
      'Kontribusi belum dihapus.',
    );

  const remove = () =>
    run(
      'delete',
      async () => {
        const { deletedContributions } = await deleteAccount();
        await getData().store.setConsent('share', false);
        session.end();
        return `Akun dihapus, termasuk ${deletedContributions} baris kontribusimu. Catatan shift di HP ini tetap ada.`;
      },
      'Akun belum dihapus.',
    );

  const coordinated = me.coordinated.map((basecamp) => basecamp.name).join(', ');

  return (
    <>
      <div className="settings-user">
        <p>{me.email}</p>
        <button type="button" className="settings-chip" disabled={busy !== null} onClick={() => void leave()}>
          {busy === 'out' ? 'Keluar…' : 'Keluar'}
        </button>
      </div>
      <Confirm
        className="settings-withdraw"
        trigger={
          <>
            <span className="settings-text">
              <strong>Tarik persetujuan komunitas</strong>
              <small>Hapus kontribusi pseudonim Anda di server</small>
            </span>
            <ArrowIcon />
          </>
        }
        question={
          <>
            <strong>Hapus semua kontribusimu di semua basecamp?</strong> Tidak bisa dibatalkan. Keanggotaan basecamp
            tetap.
          </>
        }
        yes="Ya, tarik kontribusi"
        busy={busy === 'withdraw'}
        disabled={busy !== null}
        onYes={withdraw}
      />
      <Confirm
        className="button-secondary"
        trigger="Hapus akun"
        question={
          <>
            <strong>Hapus akun {me.email}?</strong> Akun, keanggotaan, dan kontribusimu di server dihapus permanen.
            Catatan shift di HP ini tetap ada.{' '}
            <strong>
              {coordinated
                ? `Kamu koordinator ${coordinated}: basecamp itu ikut terhapus, termasuk kontribusi rider lain di dalamnya.`
                : 'Jika kamu koordinator, basecamp-mu beserta kontribusi rider lain ikut terhapus.'}
            </strong>
          </>
        }
        yes="Ya, hapus akun"
        busy={busy === 'delete'}
        disabled={busy !== null}
        onYes={remove}
      />
    </>
  );
}

/** F-35, F-36. Optional: nothing else on this screen waits for the server. */
export function AccountCard() {
  const account = useSession();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  return (
    <section className="settings-card settings-account" aria-labelledby="account-title">
      <h2 id="account-title">Akun Google (Opsional)</h2>
      {account.status === 'loading' && <p role="status">Memeriksa akun…</p>}
      {account.status === 'error' && (
        <>
          <p>Server tidak bisa dihubungi. Pantau dan riwayat tetap jalan tanpa akun.</p>
          <button type="button" className="button-secondary" onClick={() => void session.refresh()}>
            Coba lagi
          </button>
        </>
      )}
      {account.status === 'out' && (
        <>
          <p>
            {account.expired
              ? 'Sesi sudah berakhir. Masuk lagi.'
              : 'Belum masuk. Login hanya untuk berbagi ringkasan ke basecamp; pantau dan riwayat jalan tanpa akun.'}
          </p>
          <GoogleButton returnTo="/pengaturan" />
        </>
      )}
      {account.status === 'in' && <SignedIn me={account.me} onOutcome={setOutcome} />}
      {outcome && (
        <p className="settings-outcome" role={outcome.ok ? 'status' : 'alert'}>
          {outcome.text}
        </p>
      )}
    </section>
  );
}
