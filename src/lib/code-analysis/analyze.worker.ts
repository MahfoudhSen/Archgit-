import { compileWorkspace } from "@/lib/code-runner/compile";
import { analyze } from "./analyze";

type Request =
  | { id: number; type: "analyze"; path: string; code: string }
  | { id: number; type: "compile"; files: Record<string, string> };

self.onmessage = (event: MessageEvent<Request>) => {
  const request = event.data;
  if (request.type === "compile") {
    self.postMessage({ id: request.id, result: compileWorkspace(request.files) });
  } else {
    self.postMessage({ id: request.id, result: analyze(request.path, request.code) });
  }
};
