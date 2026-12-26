// Environment & infrastructure detectors: language-neutral signals only, no framework knowledge.
import type { Detector } from "../types.js";
import { detectCodePort } from "./code-port.js";
import { detectCodeUrls } from "./code-urls.js";
import { detectCompose } from "./compose.js";
import { detectDotenv } from "./dotenv.js";
import { detectHelperPorts } from "./helper-port.js";
import { detectOpenapi } from "./openapi.js";
import { detectPrisma } from "./prisma.js";

export const detectEnv: Detector = (project) => [
  ...detectDotenv(project),
  ...detectCompose(project),
  ...detectPrisma(project),
  ...detectOpenapi(project),
  ...detectCodeUrls(project),
  ...detectCodePort(project),
  ...detectHelperPorts(project),
];

export { detectCodeUrls, detectCompose, detectDotenv, detectOpenapi };
