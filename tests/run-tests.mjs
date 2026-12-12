import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Module = require("node:module");
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const compiledSrcBase = path.join(repoRoot, ".test-dist", "src");

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (typeof request === "string" && request.startsWith("@/")) {
    return origResolve.call(
      this,
      path.join(compiledSrcBase, request.slice(2)),
      parent,
      isMain,
      options,
    );
  }
  return origResolve.call(this, request, parent, isMain, options);
};

require(path.join(repoRoot, ".test-dist", "tests", "cross-role-service-lifecycle.test.js"));
require(path.join(repoRoot, ".test-dist", "tests", "driver-scan-persistence.test.js"));
require(path.join(repoRoot, ".test-dist", "tests", "stage10-consumer-flows.test.js"));
require(path.join(repoRoot, ".test-dist", "tests", "ble-elm327-protocol.test.js"));
require(path.join(repoRoot, ".test-dist", "tests", "nearby-google.test.js"));
require(path.join(repoRoot, ".test-dist", "tests", "nearby-osm.test.js"));
