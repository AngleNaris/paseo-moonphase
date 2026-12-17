import type { PluginHandlerContext } from "@getpaseo/plugin/server";

// Derive Paseo client types strictly from @getpaseo/plugin/server so store
// installs without node_modules never try to resolve @getpaseo/client.
export type PaseoApi = PluginHandlerContext["paseo"];
