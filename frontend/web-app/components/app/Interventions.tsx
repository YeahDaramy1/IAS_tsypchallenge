"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AppReveal } from "./Reveal";
import { PageTitle } from "./SectionHero";
import { Dot, Label, Panel, buttonCls, fmtDateTime, inputCls, type Tone } from "./ui";
import { apiGet, apiPost, loadAssets, type Asset } from "@/lib/platform-api";

interface ManualEvent {
  id: string;
  kind: string;
  assetTag: string;
  eventTime: string;
  author: string;
  note: string | null;
  durationMin: number | null;
  reminderHours: number | null;
  lotId: string | null;
}
interface Reminder {
  assetTag: string;
  assetName: string;
  kind: string;
  label: string;
  lastAt: string;
  lastBy: string;
  dueAt: string;
  state: "ok" | "due_soon" | "overdue";
  hoursLeft: number;
}

const KINDS: { value: string; label: string; reminder: number | null }[] = [
  { value: "filter_change", label: "Changement de filtre", reminder: 168 },
  { value: "reel_change", label: "Changement de bobine", reminder: 24 },
  { value: "product_change", label: "Changement de produit", reminder: null },
  { value: "micro_stop", label: "Micro-arrêt", reminder: null },
  { value: "other", label: "Autre intervention", reminder: null },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label]));
const STATE: Record<Reminder["state"], { label: string; t: Tone; cls: string }> = {
  overdue: { label: "En retard", t: "alarm", cls: "text-[#b3262c]" },
  due_soon: { label: "Bientôt", t: "warn", cls: "text-ink" },
  ok: { label: "À jour", t: "ok", cls: "text-ink/68" },
};
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** Manual events (filters, reels, product changes, micro-stops) and the reminders they schedule. */
export default function Interventions({ focus = "all" }: { focus?: "all" | "reminders" }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [events, setEvents] = useState<ManualEvent[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [kind, setKind] = useState("filter_change");
  const [assetTag, setAssetTag] = useState("E-301");
  const [when, setWhen] = useState(localNow);
  const [duration, setDuration] = useState("");
  const [reminder, setReminder] = useState("168");
  const [lotId, setLotId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    const [e, r] = await Promise.all([apiGet<ManualEvent[]>("/manual-events"), apiGet<Reminder[]>("/reminders")]);
    setEvents(e);
    setReminders(r);
  }, []);

  useEffect(() => {
    loadAssets().then(setAssets).catch(() => undefined);
    Promise.all([apiGet<ManualEvent[]>("/manual-events"), apiGet<Reminder[]>("/reminders")])
      .then(([e, r]) => {
        setEvents(e);
        setReminders(r);
      })
      .catch(() => setMsg({ ok: false, text: "API injoignable" }));
  }, []);

  const pickKind = (k: string) => {
    setKind(k);
    const def = KINDS.find((x) => x.value === k)?.reminder;
    setReminder(def ? String(def) : "");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await apiPost("/manual-events", {
        kind, assetTag, eventTime: new Date(when).toISOString(),
        durationMin: duration ? Number(duration) : undefined, reminderHours: reminder ? Number(reminder) : undefined,
        lotId: lotId || undefined, note: note || undefined,
      });
      setMsg({ ok: true, text: `${KIND_LABEL[kind]} enregistré sur ${assetTag}` });
      setNote("");
      setDuration("");
      await refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Échec de l'enregistrement" });
    } finally {
      setBusy(false);
    }
  };

  const overdue = reminders.filter((r) => r.state === "overdue").length;

  const reminderPanel = (
    <Panel title="Rappels" meta={overdue ? `${overdue} en retard` : `${reminders.length}`} className={focus === "reminders" ? "" : "xl:col-span-5"} flush>
      {reminders.length ? (
        reminders.map((r, i) => (
          <div key={`${r.assetTag}-${r.kind}`} className="app-rise flex items-center gap-4 border-t border-ink/[0.08] px-4 py-3 first:border-t-0" style={{ ["--i" as string]: i }}>
            <Dot t={STATE[r.state].t} ping={r.state === "overdue"} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] text-ink">
                {r.label} · <span className="font-mono text-ink/80">{r.assetTag}</span>
              </p>
              <p className="truncate text-[11.5px] text-ink/55">
                dernier le {fmtDateTime(r.lastAt)} par {r.lastBy}
              </p>
            </div>
            <div className="text-right">
              <p className={`font-mono text-[11px] uppercase tracking-[0.12em] ${STATE[r.state].cls}`}>{STATE[r.state].label}</p>
              <p className="font-mono text-[11px] tabular-nums text-ink/68">{fmtDateTime(r.dueAt)}</p>
            </div>
          </div>
        ))
      ) : (
        <p className="px-4 py-10 text-center text-[13px] text-ink/55">Aucun rappel : ajoutez une intervention avec un intervalle.</p>
      )}
    </Panel>
  );

  return (
    <div className="space-y-8 text-ink">
      <PageTitle>{focus === "reminders" ? "Rappels de maintenance" : "Événements manuels"}</PageTitle>

      {focus === "reminders" ? (
        reminderPanel
      ) : (
        <div className="grid gap-6 xl:grid-cols-12">
          <AppReveal className="xl:col-span-7">
            <form onSubmit={submit} className="app-panel grid gap-4 border border-ink/[0.11] bg-[#ffffff] p-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label className="mb-2">Type d&apos;événement</Label>
                <div className="flex flex-wrap gap-2">
                  {KINDS.map((k) => (
                    <button
                      key={k.value}
                      type="button"
                      onClick={() => pickKind(k.value)}
                      className={`border px-2.5 py-1.5 text-[12.5px] transition ${kind === k.value ? "border-[#0369a1] bg-[#0369a1]/10 text-ink" : "border-ink/12 text-ink/68 hover:border-ink/30"}`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
              </div>
              <label>
                <Label className="mb-2">Équipement</Label>
                <select value={assetTag} onChange={(e) => setAssetTag(e.target.value)} className={inputCls}>
                  {assets.map((a) => (
                    <option key={a.tag} value={a.tag}>
                      {a.tag} — {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <Label className="mb-2">Heure de l&apos;événement</Label>
                <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={inputCls} />
              </label>
              <label>
                <Label className="mb-2">Durée (min){kind === "micro_stop" ? " · obligatoire" : ""}</Label>
                <input type="number" min={0} step="0.5" value={duration} onChange={(e) => setDuration(e.target.value)} className={inputCls} />
              </label>
              <label>
                <Label className="mb-2">Rappel dans (h)</Label>
                <input type="number" min={0} step="1" value={reminder} onChange={(e) => setReminder(e.target.value)} placeholder="aucun" className={inputCls} />
              </label>
              <label>
                <Label className="mb-2">Lot concerné (facultatif)</Label>
                <input value={lotId} onChange={(e) => setLotId(e.target.value)} placeholder="LOT-001" className={inputCls} />
              </label>
              <label>
                <Label className="mb-2">Note</Label>
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={inputCls} />
              </label>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <button type="submit" disabled={busy} className={buttonCls}>
                  {busy ? "Enregistrement…" : "Enregistrer l'événement →"}
                </button>
                {msg && <span className={`app-enter text-[12.5px] ${msg.ok ? "text-ink/80" : "text-[#b3262c]"}`}>{msg.text}</span>}
              </div>
            </form>
          </AppReveal>
          {reminderPanel}
          <Panel title="Derniers événements manuels" meta={events.length} className="xl:col-span-12" flush>
            {events.length ? (
              <div className="overflow-x-auto px-4">
                <table className="w-full whitespace-nowrap text-left text-[12.5px]">
                  <thead>
                    <tr>
                      {["Heure", "Type", "Équipement", "Durée", "Rappel", "Lot", "Auteur", "Note"].map((h) => (
                        <th key={h} className="py-2.5 pr-4 font-mono text-[9.5px] font-normal uppercase tracking-[0.14em] text-ink/55">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((e) => (
                      <tr key={e.id} className="app-enter border-t border-ink/[0.08] transition-colors hover:bg-ink/[0.024]">
                        <td className="py-2 pr-4 font-mono tabular-nums text-ink/68">{fmtDateTime(e.eventTime)}</td>
                        <td className="py-2 pr-4 text-ink">{KIND_LABEL[e.kind] ?? e.kind}</td>
                        <td className="py-2 pr-4 font-mono text-ink">{e.assetTag}</td>
                        <td className="py-2 pr-4 font-mono text-ink/68">{e.durationMin ? `${e.durationMin} min` : "—"}</td>
                        <td className="py-2 pr-4 font-mono text-ink/68">{e.reminderHours ? `${e.reminderHours} h` : "—"}</td>
                        <td className="py-2 pr-4 font-mono text-ink/68">{e.lotId ?? "—"}</td>
                        <td className="py-2 pr-4 text-ink/68">{e.author}</td>
                        <td className="max-w-[260px] truncate py-2 pr-4 text-ink/68">{e.note ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-4 py-10 text-center text-[13px] text-ink/55">Aucun événement manuel.</p>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
