"use client";

import { useRef, useState } from "react";
import { downloadVoucherTemplate, readVoucherExcel, VoucherExcelResult } from "@/lib/voucherExcel";
import styles from "./PassportScan.module.css";

// "Upload Excel" button for the hotel voucher form — reads the sheet in the
// browser (lib/voucherExcel.ts) and hands the found fields, guests and
// hotels back to the form. Nothing is uploaded.
export default function VoucherExcelImport({ onImported }: { onImported: (r: VoucherExcelResult) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await readVoucherExcel(file);
      const nFields = Object.keys(r.fields).length;
      if (nFields === 0 && r.guests.length === 0 && r.hotels.length === 0) {
        setMsg({ ok: false, text: "Couldn't find any voucher details in that sheet — compare it with the template." });
        return;
      }
      onImported(r);
      const parts = [
        `${nFields} field${nFields === 1 ? "" : "s"}`,
        `${r.guests.length} guest${r.guests.length === 1 ? "" : "s"}`,
        `${r.hotels.length} hotel${r.hotels.length === 1 ? "" : "s"}`,
      ];
      setMsg({ ok: true, text: `Filled ${parts.join(", ")} from ${file.name} — please check before saving.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't read that file" });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className={styles.wrap}>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
        hidden
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <button type="button" className={styles.btn} onClick={() => inputRef.current?.click()} disabled={busy}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={busy ? styles.spin : undefined}>
          {busy ? (
            <path d="M21 12a9 9 0 1 1-2.64-6.36" strokeLinecap="round" />
          ) : (
            <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5Zm0 0v5h5M9 12l6 6m0-6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
        {busy ? "Reading Excel…" : "Upload Excel"}
      </button>
      <span className={msg ? (msg.ok ? styles.ok : styles.err) : styles.hint}>
        {msg ? (
          msg.text
        ) : (
          <>
            Fill the whole voucher from an .xlsx / .csv sheet ·{" "}
            <button
              type="button"
              onClick={downloadVoucherTemplate}
              style={{ background: "none", border: 0, padding: 0, color: "var(--accent)", cursor: "pointer", font: "inherit", textDecoration: "underline" }}
            >
              Download template
            </button>
          </>
        )}
      </span>
    </div>
  );
}
