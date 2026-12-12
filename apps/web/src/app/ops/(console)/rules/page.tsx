import type { Metadata } from "next";
import { Suspense } from "react";
import { ActionButton } from "@/components/ops/action-button";
import { Badge, PageHeader, Panel, Skeleton } from "@/components/ops/kit";
import { opsStamp } from "@/lib/format";
import { opsApi } from "@/lib/ops";
import { activateConfig } from "../../actions";
import { WeightsEditor } from "./weights-editor";

export const metadata: Metadata = { title: "Weights" };

export default function RulesPage() {
  return (
    <>
      <PageHeader
        title="Weights & settings"
        description="How much each factor counts, per urgency level. Changes are saved as a new version with a note, previewed against sample patients first, and every match records the version it used, so any decision can be replayed and any change rolled back."
      />
      <Suspense fallback={<Skeleton className="h-[40rem]" />}>
        <Rules />
      </Suspense>
    </>
  );
}

async function Rules() {
  const { active_version, versions } = await opsApi.configs();
  const active = versions.find((v) => v.version === active_version) ?? versions[0];
  if (!active) return null;
  const nextVersion = Math.max(...versions.map((v) => v.version)) + 1;

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_18rem]">
      <WeightsEditor
        key={`${active.version}-${nextVersion}`}
        active={active.config}
        nextVersion={nextVersion}
      />
      <Panel title="Version history" flush>
        <ol className="divide-y divide-teal-800/6">
          {versions.map((v) => (
            <li key={v.version} className="px-5 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-teal-900">Version {v.version}</span>
                {v.active ? (
                  <Badge tone="solid">Active</Badge>
                ) : (
                  <ActionButton
                    action={activateConfig.bind(null, v.version)}
                    confirm={`Make version ${v.version} active? New matches will use it straight away.`}
                  >
                    {v.version < active_version ? "Roll back" : "Activate"}
                  </ActionButton>
                )}
              </div>
              <p className="mt-1 text-sm text-teal-900/85">{v.note || "No note"}</p>
              <p className="mt-0.5 text-xs text-muted">
                {v.created_by} · {opsStamp(v.created_at)}
              </p>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
