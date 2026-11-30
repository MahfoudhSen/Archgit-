"use client";

import { ArrowDownRight, ArrowUpLeft, ExternalLink, FileCode2, X } from "lucide-react";

import {
  type Architecture,
  type ArchitectureNode,
  LAYERS,
  NODE_TYPE_LABELS,
  edgeText,
} from "@/lib/architecture/types";
import { supportFolder } from "@/lib/architecture/all-files";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LAYER_COLORS, NODE_ICONS } from "./arch-node";

const FILES_SHOWN = 12;

/** Where a supporting box's files live: "frontend/", or the top of the repository. */
function whereSupport(node: ArchitectureNode): string {
  const folder = supportFolder(node);
  return folder ? `${folder}/` : "top of the repository";
}

/** Side panel for the selected component (spec 21): purpose, files, connections, concepts. */
export function Inspector({
  node,
  architecture,
  fileUrl,
  onSelect,
  onClose,
}: {
  node: ArchitectureNode;
  architecture: Architecture;
  fileUrl: (path: string) => string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const byId = new Map(architecture.nodes.map((n) => [n.id, n]));
  const incoming = architecture.edges.filter((e) => e.target === node.id && byId.has(e.source));
  const outgoing = architecture.edges.filter((e) => e.source === node.id && byId.has(e.target));
  // A saved file runs from the part that writes it to the part that reads it, so it isn't "used by".
  const isData = (e: { relationship: string }) => e.relationship === "shares-data";
  const usedBy = incoming.filter((e) => !isData(e));
  const dependsOn = outgoing.filter((e) => !isData(e));
  const dataFrom = incoming.filter(isData);
  const dataTo = outgoing.filter(isData);
  const hasDataLinks = dataFrom.length + dataTo.length > 0;
  const fileNames = (files: string[] | undefined) => (files ?? []).map((file) => file.split("/").pop()).join(", ");
  const Icon = NODE_ICONS[node.type];
  const layer = LAYERS.find((l) => l.id === node.layer);

  return (
    <aside aria-label={`${node.name} details`} className="bg-card flex h-full flex-col overflow-hidden rounded-xl border">
      <div className="flex items-start gap-3 border-b p-4">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-lg"
          style={{
            background: `color-mix(in oklch, ${LAYER_COLORS[node.layer]} 16%, transparent)`,
            color: LAYER_COLORS[node.layer],
          }}
        >
          <Icon className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-6 font-semibold">{node.name}</h2>
          <p className="text-muted-foreground text-xs">
            {node.group ? `${node.group} · ` : ""}
            {node.support ? `Project files · ${whereSupport(node)}` : `${NODE_TYPE_LABELS[node.type]} · ${layer?.name}`}
          </p>
        </div>
        <Button variant="ghost" size="icon" className="-mt-1 -mr-2 size-8" onClick={onClose} aria-label="Close details">
          <X />
        </Button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-sm">
        <section className="space-y-1.5">
          <h3 className="text-muted-foreground text-xs font-medium tracking-wider uppercase">Purpose</h3>
          <p className="leading-relaxed">{node.description || "No description yet."}</p>
        </section>

        {node.highlights?.length ? (
          <section className="space-y-1.5">
            <h3 className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
              {node.type === "api" ? "Endpoints" : node.id.startsWith("docs:") ? "Includes" : "Main parts in the code"}
            </h3>
            <ul className="flex flex-wrap gap-1.5">
              {node.highlights.map((item) => (
                <li key={item} className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">
                  {item}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {node.fileCount > 0 ? (
          <section className="space-y-1.5">
            <h3 className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
              Files <span className="font-normal normal-case">({node.fileCount})</span>
            </h3>
            <ul className="space-y-0.5">
              {node.files.slice(0, FILES_SHOWN).map((path) => {
                const href = fileUrl(path);
                return (
                  <li key={path}>
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:bg-accent group flex items-center gap-1.5 rounded px-1.5 py-1 font-mono text-xs"
                        title={path}
                      >
                        <FileCode2 className="text-muted-foreground size-3.5 shrink-0" />
                        <span className="truncate">{path}</span>
                        <ExternalLink className="text-muted-foreground ml-auto size-3 shrink-0 opacity-0 group-hover:opacity-100" />
                      </a>
                    ) : (
                      <span className="flex items-center gap-1.5 px-1.5 py-1 font-mono text-xs" title={path}>
                        <FileCode2 className="text-muted-foreground size-3.5 shrink-0" />
                        <span className="truncate">{path}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {node.fileCount > FILES_SHOWN ? (
              <p className="text-muted-foreground px-1.5 text-xs">and {node.fileCount - FILES_SHOWN} more</p>
            ) : null}
          </section>
        ) : null}

        {dataFrom.length ? (
          <Connections
            title="Gets data from"
            icon={<ArrowUpLeft className="size-3.5" />}
            items={dataFrom.map((e) => ({ id: e.source, label: fileNames(e.dataFiles) }))}
            byId={byId}
            onSelect={onSelect}
            empty=""
          />
        ) : null}
        {dataTo.length ? (
          <Connections
            title="Sends data to"
            icon={<ArrowDownRight className="size-3.5" />}
            items={dataTo.map((e) => ({ id: e.target, label: fileNames(e.dataFiles) }))}
            byId={byId}
            onSelect={onSelect}
            empty=""
          />
        ) : null}
        {usedBy.length || !hasDataLinks ? (
          <Connections
            title="Used by"
            icon={<ArrowUpLeft className="size-3.5" />}
            items={usedBy.map((e) => ({ id: e.source, label: `${edgeText(e)}${e.inferred ? " (implied)" : ""}` }))}
            byId={byId}
            onSelect={onSelect}
            empty="Nothing in the app uses this directly."
          />
        ) : null}
        {dependsOn.length || !hasDataLinks ? (
          <Connections
            title="Depends on"
            icon={<ArrowDownRight className="size-3.5" />}
            items={dependsOn.map((e) => ({ id: e.target, label: `${edgeText(e)}${e.inferred ? " (implied)" : ""}` }))}
            byId={byId}
            onSelect={onSelect}
            empty="This doesn't depend on other parts of the app."
          />
  
        ) : null}

        {node.concepts.length ? (
          <section className="space-y-2">
            <h3 className="text-muted-foreground text-xs font-medium tracking-wider uppercase">Concepts</h3>
            <div className="flex flex-wrap gap-1.5">
              {node.concepts.map((concept) => (
                <Badge key={concept} variant="secondary" className="font-normal">
                  {concept}
                </Badge>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </aside>
  );
}

function Connections({
  title,
  icon,
  items,
  byId,
  onSelect,
  empty,
}: {
  title: string;
  icon: React.ReactNode;
  items: { id: string; label: string }[];
  byId: Map<string, ArchitectureNode>;
  onSelect: (id: string) => void;
  empty: string;
}) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium tracking-wider uppercase">
        {icon}
        {title}
      </h3>
      {items.length ? (
        <ul className="space-y-0.5">
          {items.map((item) => {
            const target = byId.get(item.id)!;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className="hover:bg-accent flex w-full items-center gap-2 rounded px-1.5 py-1 text-left"
                >
                  <span className="size-2 shrink-0 rounded-full" style={{ background: LAYER_COLORS[target.layer] }} />
                  <span className="truncate">{target.name}</span>
                  <span className="text-muted-foreground ml-auto shrink-0 text-xs">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground text-xs">{empty}</p>
      )}
    </section>
  );
}
