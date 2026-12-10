import { useEffect, useId, useState } from "react";
import { Button, Modal } from "../portal/kit";

export default function VoucherScanner({ onScan, onClose }) {
  const id = useId().replace(/[^a-z\d-]/gi, "");
  const [error, setError] = useState("");

  useEffect(() => {
    let scanner;
    let started = false;
    let closed = false;
    let scanned = false;
    const stop = () => {
      if (!started) return;
      started = false;
      scanner.stop().catch(() => {});
    };
    async function start() {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (closed) return;
        scanner = new Html5Qrcode(id);
        await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: 220 }, (text) => {
          if (closed || scanned || !text.startsWith("tdc-voucher:")) return;
          scanned = true;
          onScan(text);
        }, () => {});
        started = true;
        if (closed) stop();
      } catch {
        if (!closed) setError("Camera unavailable. Allow camera access and try again.");
      }
    }
    start();
    return () => { closed = true; stop(); };
  }, [id, onScan]);

  return (
    <Modal open title="Scan voucher QR" onClose={onClose}
      footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <div id={id} />
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
