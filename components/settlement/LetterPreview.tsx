"use client";

import { useState } from "react";

export function LetterPreview({ de, en }: { de: string; en: string }) {
  const [lang, setLang] = useState<"de" | "en">("de");
  const [copied, setCopied] = useState(false);
  const text = lang === "de" ? de : en;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="letter">
      <div className="choice-row" role="tablist">
        <button className={lang === "de" ? "choice-button selected" : "choice-button"} type="button" role="tab" aria-selected={lang === "de"} onClick={() => setLang("de")}>Deutsch</button>
        <button className={lang === "en" ? "choice-button selected" : "choice-button"} type="button" role="tab" aria-selected={lang === "en"} onClick={() => setLang("en")}>English</button>
      </div>
      <pre className="letter-text" aria-readonly="true">{text}</pre>
      <div className="dialog-actions">
        <button className="secondary-button" type="button" onClick={() => void copy()}>{copied ? "Copied ✓" : "Copy"}</button>
        <a className="secondary-button" download={`mietproof-letter-${lang}.txt`} href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}>Download</a>
      </div>
    </section>
  );
}
