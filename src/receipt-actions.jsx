import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Download, Eye, X } from 'lucide-react';
import { arcFor, usdc } from './arc';
import { prepareReceipt } from './receipt';

export function ReceiptActions(props) {
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef(null);
  const cached = useRef(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (cached.current) URL.revokeObjectURL(cached.current.url);
      cached.current = null;
    };
  }, []);

  useEffect(() => {
    if (preview) dialog.current.showModal();
  }, [preview]);

  async function open(action) {
    if (pending) return;
    setPending(action);
    setError('');
    try {
      if (!cached.current) {
        const [receipt, { receiptImage }] = await Promise.all([
          prepareReceipt({ ...props, usdc }, arcFor(props.network)),
          import('./receipt-image'),
        ]);
        const blob = await receiptImage(receipt);
        if (!mounted.current) return;
        cached.current = { receipt, url: URL.createObjectURL(blob) };
      }
      if (action === 'preview') {
        setPreview(cached.current);
      } else {
        const link = document.createElement('a');
        link.href = cached.current.url;
        link.download = cached.current.receipt.filename;
        document.body.append(link);
        link.click();
        link.remove();
      }
    } catch (cause) {
      setError(cause.shortMessage ? 'Arc could not load the transaction details. Please retry.' : cause.message);
    } finally { setPending(''); }
  }

  return <>
    <div className="row wrap receipt-buttons">
      <button type="button" className="button button-small" onClick={() => open('preview')} disabled={!!pending}><Eye size={16} />{pending === 'preview' ? 'Preparing…' : 'Preview'}</button>
      <button type="button" className="button button-small button-purple" onClick={() => open('download')} disabled={!!pending}><Download size={16} />{pending === 'download' ? 'Creating PNG…' : 'Download receipt'}</button>
    </div>
    {error && <p className="notice error" role="alert">{error}</p>}
    {preview && <dialog ref={dialog} className="modal receipt-preview" aria-label="Receipt preview" onClose={() => { setPreview(null); setZoom(false); }}>
      <div className="row between">
        <a className="button button-small button-purple" href={preview.url} download={preview.receipt.filename}><Download size={16} /> Download PNG</a>
        <button type="button" aria-label="Close preview" className="icon-button" onClick={() => dialog.current.close()}><X size={20} /></button>
      </div>
      <div className="receipt-viewport">
        <button type="button" className="receipt-sheet" aria-pressed={zoom} aria-label="Enlarge receipt" onClick={() => setZoom(!zoom)}>
          <img src={preview.url} alt={`${preview.receipt.last.title} receipt for ${props.item.title}, ${preview.receipt.amount} USDC on ${preview.receipt.arcLabel}, ${preview.receipt.last.date}`} />
        </button>
      </div>
      <a className="text-link receipt-explorer" href={preview.receipt.last.url} target="_blank" rel="noreferrer">Verify on Arc Explorer <ArrowUpRight size={16} /></a>
    </dialog>}
  </>;
}
