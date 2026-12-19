#!/usr/bin/env node
/**
 * Local offline build pipeline for WebForge's Kokonut React/Tailwind/Motion editor surfaces
 * and the `/dev/editor` reference gallery. Zero runtime CDN or network access.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildEditorBundle } from "../tools/editor-bundle.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

await buildEditorBundle(root, { log: console.log });
