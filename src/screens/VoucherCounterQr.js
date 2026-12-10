import React, { useEffect, useState } from "react";
import axios from "axios";
import QRCode from "qrcode";
import { Button, Modal } from "../portal/kit";
import { API_ORIGIN } from "../config/api";

const root = `${API_ORIGIN}/api/engagement/brand/voucher-counter`;

export default function VoucherCounterQr({ token, onScan, onClose }) {
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    const options = { headers: { Authorization: `Bearer ${token}` }, signal: ctl.signal };
    let timer;
    async function poll(id) {
      try {
        const { data } = await axios.get(`${root}/${id}`, options);
        if (ctl.signal.aborted) return;
        if (data.qr) onScan(data.qr);
        else timer = setTimeout(() => poll(id), 2000);
      } catch {
        if (!ctl.signal.aborted) setError("The counter session ended or lost its connection.");
      }
    }
    async function start() {
      try {
        const { data } = await axios.post(root, {}, options);
        const url = await QRCode.toDataURL(data.qr, { width: 320, margin: 3 });
        if (ctl.signal.aborted) return;
        setImage(url);
        poll(data.id);
      } catch {
        if (!ctl.signal.aborted) setError("Could not create a counter QR.");
      }
    }
    start();
    return () => { ctl.abort(); clearTimeout(timer); };
  }, [attempt, onScan, token]);

  return (
    <Modal open title="Counter redemption QR" onClose={onClose}
      footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <p>Ask the student to open a voucher in My rewards and tap Scan brand counter QR. Review the voucher before confirming.</p>
      {error ? <><p role="alert">{error}</p><Button onClick={() => {
        setImage("");
        setError("");
        setAttempt(value => value + 1);
      }}>Generate fresh QR</Button></> : image ? (
        <><img src={image} width={260} height={260} alt="Brand counter QR for the student to scan" /><p role="status">Waiting for student scan</p></>
      ) : <p role="status">Preparing counter QR</p>}
    </Modal>
  );
}
