import './states.css';

export function ErrorCard({ onRetry }) {
  return (
    <div className="card sh-state" role="alert">
      <p className="sh-strong">Penyimpanan di HP tidak bisa dibaca</p>
      <p>Datanya tidak dihapus. Coba lagi, atau tutup dan buka ulang aplikasi.</p>
      <button type="button" className="sh-btn sh-outline" onClick={onRetry}>
        Coba lagi
      </button>
    </div>
  );
}

export const Loading = ({ children }) => (
  <p className="card sh-state" role="status">
    {children}
  </p>
);
