#!/usr/bin/env node
import { run } from "./commands.js";

const code = await run(process.argv.slice(2));
// -1: a long-running mode (the daemon) keeps the process alive.
if (code >= 0) process.exit(code);
