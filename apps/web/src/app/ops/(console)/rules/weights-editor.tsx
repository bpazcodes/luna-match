"use client";
/**
 * Edit a draft of the engine configuration and see, live, how it would re-rank sample
 * patients before saving it as a new version.
 */
import {
  type EngineConfig,
  FEATURE_IDS,
  FEATURE_LABELS,
  type FeatureId,
  type RelaxablePreference,
} from "@luna/shared";
import { useEffect, useState, useTransition } from "react";
import { previewConfig, saveConfig } from "@/app/ops/actions";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Preview } from "@/lib/ops";
import { SAMPLE_INTAKES } from "./samples";

type Draft = Omit<EngineConfig, "created_at">;
type Profile = "flexible" | "immediate";

const PROFILES: { id: Profile; label: string; hint: string }[] = [
  {
    id: "flexible",
    label: "Flexible",
    hint: "Patient can wait for the right fit: clinical fit leads.",
  },
  { id: "immediate", label: "As soon as possible", hint: "Speed of access leads." },
];

const FEATURE_HINTS: Record<FeatureId, string> = {
  availability: "How soon the first opening is (full credit within the hour, none after 7 days)",
  insurance: "In-network with the patient's plan",
  specialty: "Shares the patient's focus areas",
  language: "Speaks the patient's language",
  gender: "Matches a stated gender preference",
  time_slots: "Has openings in the patient's preferred times",
  clinical_depth: "Perinatal certification, trauma-informed, culturally responsive",
};

const toDraft = (c: EngineConfig, version: number): Draft => {
  const { created_at: _, ...rest } = structuredClone(c);
  return { ...rest, version };
};

export function WeightsEditor({
  active,
  nextVersion,
}: {
  active: EngineConfig;
  nextVersion: number;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(active, nextVersion));
  const [profile, setProfile] = useState<Profile>("flexible");
  const [sampleId, setSampleId] = useState(SAMPLE_INTAKES[0]?.id ?? "");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewing, startPreview] = useTransition();
  const [note, setNote] = useState("");
  const [activate, setActivate] = useState(true);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSave] = useTransition();

  const original = toDraft(active, nextVersion);
  const dirty = JSON.stringify(draft) !== JSON.stringify(original);
  const sample = SAMPLE_INTAKES.find((s) => s.id === sampleId) ?? SAMPLE_INTAKES[0];

  useEffect(() => {
    if (!sample) return;
    let stale = false;
    const timer = setTimeout(() => {
      startPreview(async () => {
        const result = await previewConfig(sample.intake, draft);
        if (stale) return;
        if (result.ok) {
          setPreview(result.data);
          setPreviewError(null);
        } else setPreviewError(result.error);
      });
    }, 350);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [draft, sample]);

  const weights = draft.weights[profile];
  const applicable = FEATURE_IDS.filter(
    (f) => f !== "clinical_depth" || draft.flags.clinical_depth,
  );
  const total = applicable.reduce((sum, f) => sum + weights[f], 0);

  const setWeight = (f: FeatureId, value: number) =>
    setDraft((d) => ({
      ...d,
      weights: { ...d.weights, [profile]: { ...d.weights[profile], [f]: value } },
    }));

  const moveRelaxation = (index: number, by: -1 | 1) =>
    setDraft((d) => {
      const order = [...d.relaxation.order];
      const [item] = order.splice(index, 1);
      if (item) order.splice(index + by, 0, item);
      return { ...d, relaxation: { ...d.relaxation, order } };
    });

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-teal-800/10 bg-paper">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-800/8 px-5 py-3.5">
          <div>
            <h2 className="font-semibold text-teal-900">Draft for version {nextVersion}</h2>
            <p className="mt-0.5 text-sm text-muted">
              Weights are relative: each factor&rsquo;s share of the score is shown on the right.
            </p>
          </div>
          <div
            className="flex rounded-full bg-cream-deep p-1"
            role="tablist"
            aria-label="Urgency profile"
          >
            {PROFILES.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={profile === p.id}
                onClick={() => setProfile(p.id)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-sm font-medium transition",
                  profile === p.id ? "bg-paper text-teal-900 shadow-sm" : "text-muted",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5">
          <p className="mb-4 text-sm text-teal-900/80">
            {PROFILES.find((p) => p.id === profile)?.hint}
          </p>
          <ul className="space-y-4">
            {FEATURE_IDS.map((f) => {
              const off = f === "clinical_depth" && !draft.flags.clinical_depth;
              const share = off || total === 0 ? 0 : weights[f] / total;
              const changed = weights[f] !== original.weights[profile][f];
              return (
                <li
                  key={f}
                  className={cn(
                    "grid items-center gap-x-4 gap-y-1 sm:grid-cols-[12rem_1fr_7rem]",
                    off && "opacity-50",
                  )}
                >
                  <label htmlFor={`w-${f}`} className="text-sm">
                    <span className="font-semibold text-teal-900">
                      {FEATURE_LABELS[f]}
                      {changed && <span className="ml-1.5 text-amber-400">●</span>}
                    </span>
                    <span className="block text-xs text-muted">{FEATURE_HINTS[f]}</span>
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      id={`w-${f}`}
                      type="range"
                      min={0}
                      max={0.5}
                      step={0.01}
                      value={weights[f]}
                      disabled={off}
                      onChange={(e) => setWeight(f, Number(e.target.value))}
                      className="w-full accent-teal-700"
                    />
                    <span className="w-10 text-right text-sm tabular-nums text-teal-900">
                      {weights[f].toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-teal-800/8">
                      <span
                        className="block h-full rounded-full bg-teal-600 transition-all"
                        style={{ width: `${share * 100}%` }}
                      />
                    </span>
                    <span className="w-9 text-right text-xs tabular-nums text-muted">
                      {Math.round(share * 100)}%
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>

          <label className="mt-5 flex items-start gap-3 rounded-xl bg-cream/70 px-4 py-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-teal-700"
              checked={draft.flags.clinical_depth}
              onChange={(e) =>
                setDraft((d) => ({ ...d, flags: { ...d.flags, clinical_depth: e.target.checked } }))
              }
            />
            <span>
              <span className="font-semibold text-teal-900">Use the clinical match score</span>
              <span className="block text-muted">
                Adds clinical depth for both profiles. Off by default until the clinical team
                validates it.
              </span>
            </span>
          </label>
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-teal-800/10 bg-paper p-5">
          <h2 className="font-semibold text-teal-900">Guardrails</h2>
          <div className="mt-4 space-y-5 text-sm">
            <NumberSetting
              label="Load balancing: max nudge"
              hint="Rank points a less busy clinician can gain (a busy one can lose). Kept small so fit always wins."
              value={draft.load_balancing.max_nudge_points}
              min={0}
              max={5}
              step={0.5}
              suffix=" pts"
              onChange={(v) =>
                setDraft((d) => ({
                  ...d,
                  load_balancing: { ...d.load_balancing, max_nudge_points: v },
                }))
              }
            />
            <NumberSetting
              label="Full matches before relaxing"
              hint="Below this, the engine loosens one preference at a time."
              value={draft.relaxation.min_full_matches}
              min={1}
              max={6}
              step={1}
              onChange={(v) =>
                setDraft((d) => ({ ...d, relaxation: { ...d.relaxation, min_full_matches: v } }))
              }
            />
            <NumberSetting
              label="Clinicians shown"
              hint="Enough to choose from, few enough to decide."
              value={draft.max_results}
              min={3}
              max={10}
              step={1}
              onChange={(v) => setDraft((d) => ({ ...d, max_results: v }))}
            />
          </div>
        </div>
        <div className="rounded-2xl border border-teal-800/10 bg-paper p-5">
          <h2 className="font-semibold text-teal-900">Relaxation order</h2>
          <p className="mt-1 text-sm text-muted">
            When there aren&rsquo;t enough full matches, loosen these first to last. Language goes
            last by default: communication matters most.
          </p>
          <ol className="mt-3 space-y-1.5">
            {draft.relaxation.order.map((p: RelaxablePreference, i) => (
              <li
                key={p}
                className="flex items-center gap-2 rounded-xl border border-teal-800/10 px-3 py-1.5 text-sm"
              >
                <span className="w-4 tabular-nums text-muted">{i + 1}</span>
                <span className="flex-1 text-teal-900">{FEATURE_LABELS[p]}</span>
                <button
                  type="button"
                  aria-label={`Move ${FEATURE_LABELS[p]} earlier`}
                  disabled={i === 0}
                  onClick={() => moveRelaxation(i, -1)}
                  className="rounded-full px-2 text-teal-700 hover:bg-teal-50 disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${FEATURE_LABELS[p]} later`}
                  disabled={i === draft.relaxation.order.length - 1}
                  onClick={() => moveRelaxation(i, 1)}
                  className="rounded-full px-2 text-teal-700 hover:bg-teal-50 disabled:opacity-30"
                >
                  ↓
                </button>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="rounded-2xl border border-teal-800/10 bg-paper">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-800/8 px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-teal-900">
              Preview {previewing && <Spinner className="text-teal-700" />}
            </h2>
            <p className="mt-0.5 text-sm text-muted">
              Same patient, live availability, current caseload. Only the weights differ.
            </p>
          </div>
          <select
            value={sampleId}
            onChange={(e) => setSampleId(e.target.value)}
            aria-label="Sample patient"
            className="max-w-full rounded-full border border-teal-800/15 bg-paper px-3 py-1.5 text-sm text-teal-900"
          >
            {SAMPLE_INTAKES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="p-5">
          {previewError && <p className="text-sm text-clay-700">{previewError}</p>}
          {preview && (
            <PreviewTable preview={preview} activeVersion={active.version} dirty={dirty} />
          )}
        </div>
      </section>

      <section
        className={cn(
          "rounded-2xl border border-teal-800/15 bg-paper/95 p-4",
          dirty && "sticky bottom-4 z-10 shadow-(--shadow-lift) backdrop-blur",
        )}
      >
        <form
          className="flex flex-col gap-3 md:flex-row md:items-center"
          onSubmit={(event) => {
            event.preventDefault();
            setSaveMessage(null);
            startSave(async () => {
              const { version: _, ...config } = draft;
              const result = await saveConfig(config, note, activate);
              setSaveMessage(
                result.ok
                  ? { ok: true, text: `Saved as version ${result.data.version}.` }
                  : { ok: false, text: result.error },
              );
              if (result.ok) setNote("");
            });
          }}
        >
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              dirty
                ? "Why this change? (kept in the history)"
                : "Make a change to save a new version"
            }
            aria-label="Change note"
            disabled={!dirty}
            className="min-w-0 flex-1 rounded-full border border-teal-800/15 bg-paper px-4 py-2 text-sm text-teal-900 focus:border-teal-700 focus:outline-none disabled:bg-cream/60"
          />
          <label className="flex items-center gap-2 text-sm text-teal-900">
            <input
              type="checkbox"
              checked={activate}
              onChange={(e) => setActivate(e.target.checked)}
              className="size-4 accent-teal-700"
            />
            Make it active now
          </label>
          <div className="flex items-center gap-2">
            {dirty && (
              <button
                type="button"
                onClick={() => setDraft(original)}
                className="rounded-full px-3 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50"
              >
                Discard
              </button>
            )}
            <button
              type="submit"
              disabled={!dirty || saving || note.trim().length < 3}
              className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-5 py-2 text-sm font-semibold text-teal-900 hover:bg-amber-300 disabled:opacity-50"
            >
              {saving && <Spinner />} Save version {nextVersion}
            </button>
          </div>
        </form>
        {saveMessage && (
          <p
            role="status"
            className={cn("mt-2 text-sm", saveMessage.ok ? "text-teal-800" : "text-clay-700")}
          >
            {saveMessage.text}
          </p>
        )}
      </section>
    </div>
  );
}

function NumberSetting(props: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  const id = props.label.replace(/\W+/g, "-").toLowerCase();
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="font-semibold text-teal-900">
          {props.label}
        </label>
        <span className="tabular-nums text-teal-900">
          {props.value}
          {props.suffix}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="mt-1.5 w-full accent-teal-700"
      />
      <p className="text-xs text-muted">{props.hint}</p>
    </div>
  );
}

function GroupLabel({ label }: { label: string }) {
  return (
    <span className="mt-2 mb-0.5 block truncate text-[0.7rem] font-semibold uppercase tracking-wide text-teal-700">
      {label}
    </span>
  );
}

function PreviewTable({
  preview,
  activeVersion,
  dirty,
}: {
  preview: Preview;
  activeVersion: number;
  dirty: boolean;
}) {
  const before = new Map(preview.current.map((r) => [r.clinician_id, r]));
  const dropped = preview.current.filter(
    (r) => !preview.candidate.some((c) => c.clinician_id === r.clinician_id),
  );
  return (
    <div>
      <p className="mb-4 text-xs text-muted">
        Order follows the results page: full matches first, then close matches grouped by what they
        keep (language before insurance, and so on), then score within each group. Weights change
        the scores; the relaxation order changes the groups.
      </p>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Now · version {activeVersion}
          </h3>
          <ol className="mt-2 space-y-1">
            {preview.current.map((r, i) => (
              <li key={r.clinician_id}>
                {r.group !== preview.current[i - 1]?.group && <GroupLabel label={r.group} />}
                <span className="flex items-center gap-2 text-sm text-teal-900">
                  <span className="w-4 text-right tabular-nums text-muted">{r.rank}</span>
                  <span className="flex-1 truncate">{r.full_name}</span>
                  <span className="w-8 text-right tabular-nums">{r.score}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            {dirty ? "With your draft" : "With your draft (no changes yet)"}
          </h3>
          <ol className="mt-2 space-y-1">
            {preview.candidate.map((r, i) => {
              const was = before.get(r.clinician_id);
              const delta = was ? was.rank - r.rank : null;
              return (
                <li key={r.clinician_id}>
                  {r.group !== preview.candidate[i - 1]?.group && <GroupLabel label={r.group} />}
                  <span className="flex items-center gap-2 text-sm text-teal-900">
                    <span className="w-4 text-right tabular-nums text-muted">{r.rank}</span>
                    <span className="flex-1 truncate">{r.full_name}</span>
                    <span
                      className={cn(
                        "w-12 text-right text-xs font-semibold",
                        delta === null && "text-amber-400",
                        delta !== null && delta > 0 && "text-teal-600",
                        delta !== null && delta < 0 && "text-clay-700",
                      )}
                    >
                      {delta === null
                        ? "new"
                        : delta > 0
                          ? `▲ ${delta}`
                          : delta < 0
                            ? `▼ ${-delta}`
                            : ""}
                    </span>
                    <span className="w-8 text-right tabular-nums">{r.score}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          {dropped.length > 0 && (
            <p className="mt-2 text-xs text-clay-700">
              No longer shown: {dropped.map((d) => d.full_name).join(", ")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
