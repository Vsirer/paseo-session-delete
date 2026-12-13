import type { PluginServerContext } from "@getpaseo/plugin/server";
import { deleteSessions } from "./server/delete";
import { deleteSessionsRpc } from "./shared/delete";

export default function contribute(server: PluginServerContext) {
  server.handle(deleteSessionsRpc, deleteSessions);
  return () => {};
}
