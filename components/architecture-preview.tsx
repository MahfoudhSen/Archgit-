"use client";

import { useMemo } from "react";
import {
  ReactFlow,
  Node,
  Edge,
  Controls,
  Background,
  BackgroundVariant,
  Panel,
} from "reactflow";
import "reactflow/dist/style.css";
import { motion } from "framer-motion";
import { Layers, Database, Server, Globe, Lock, Users } from "lucide-react";

const CustomNode = ({ data }: { data: any }) => {
  const IconComponent = data.icon;

  return (
    <motion.div
      initial={{ scale: 0.8, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      whileHover={{ scale: 1.05 }}
      className="px-6 py-4 rounded-xl border-2 border-border/50 bg-card/80 shadow-lg backdrop-blur-sm transition-all duration-200 cursor-pointer hover:border-primary hover:shadow-xl"
    >
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-muted">
          <IconComponent className="w-5 h-5 text-muted-foreground" />
        </div>
        <div>
          <div className="font-semibold text-sm">{data.label}</div>
          <div className="text-xs text-muted-foreground">{data.description}</div>
        </div>
      </div>
    </motion.div>
  );
};

const nodeTypes = {
  custom: CustomNode,
};

export function ArchitecturePreview() {
  const nodes: Node[] = useMemo(
    () => [
      {
        id: "1",
        type: "custom",
        position: { x: 400, y: 20 },
        data: {
          label: "React Frontend",
          description: "User Interface",
          icon: Globe,
        },
      },
      {
        id: "2",
        type: "custom",
        position: { x: 400, y: 140 },
        data: {
          label: "REST API",
          description: "Backend Gateway",
          icon: Server,
        },
      },
      {
        id: "3",
        type: "custom",
        position: { x: 200, y: 260 },
        data: {
          label: "Auth Service",
          description: "Authentication",
          icon: Lock,
        },
      },
      {
        id: "4",
        type: "custom",
        position: { x: 600, y: 260 },
        data: {
          label: "User Service",
          description: "User Management",
          icon: Users,
        },
      },
      {
        id: "5",
        type: "custom",
        position: { x: 400, y: 380 },
        data: {
          label: "PostgreSQL",
          description: "Database",
          icon: Database,
        },
      },
    ],
    []
  );

  const edges: Edge[] = useMemo(
    () => [
      {
        id: "e1-2",
        source: "1",
        target: "2",
        animated: true,
        style: { stroke: "hsl(var(--primary))", strokeWidth: 2 },
      },
      {
        id: "e2-3",
        source: "2",
        target: "3",
        animated: false,
        style: { stroke: "hsl(var(--muted-foreground))", strokeWidth: 2 },
      },
      {
        id: "e2-4",
        source: "2",
        target: "4",
        animated: false,
        style: { stroke: "hsl(var(--muted-foreground))", strokeWidth: 2 },
      },
      {
        id: "e3-5",
        source: "3",
        target: "5",
        animated: false,
        style: { stroke: "hsl(var(--muted-foreground))", strokeWidth: 2 },
      },
      {
        id: "e4-5",
        source: "4",
        target: "5",
        animated: false,
        style: { stroke: "hsl(var(--muted-foreground))", strokeWidth: 2 },
      },
    ],
    []
  );

  return (
    <div className="relative">
      <div className="absolute -inset-4 bg-gradient-to-r from-primary/20 via-primary/10 to-primary/20 blur-3xl -z-10" />

      <div className="rounded-3xl border-2 border-border/50 overflow-hidden shadow-2xl bg-background/80 backdrop-blur">
        <div className="h-[600px] w-full">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            attributionPosition="bottom-left"
            proOptions={{ hideAttribution: true }}
            minZoom={0.5}
            maxZoom={1.5}
            defaultViewport={{ x: 0, y: 0, zoom: 1 }}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1}
              color="hsl(var(--muted-foreground))"
              className="opacity-30"
            />
            <Controls className="bg-card border border-border rounded-lg shadow-lg" />

            <Panel position="top-left" className="bg-card/80 backdrop-blur border border-border/50 rounded-lg px-4 py-2 shadow-lg">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium">Live Architecture View</span>
              </div>
            </Panel>

            <Panel position="top-right" className="bg-card/80 backdrop-blur border border-border/50 rounded-lg px-4 py-2 shadow-lg">
              <div className="text-xs text-muted-foreground">
                Interactive • Click to explore
              </div>
            </Panel>
          </ReactFlow>
        </div>
      </div>

      {/* Instruction hint */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1 }}
        className="text-center mt-6 text-sm text-muted-foreground"
      >
        This is what your entire codebase looks like as an interactive map
      </motion.div>
    </div>
  );
}
