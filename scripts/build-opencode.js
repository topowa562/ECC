#!/usr/bin/env node

const fs = require("node:fs")
const path = require("node:path")
const { execFileSync } = require("node:child_process")

const rootDir = path.resolve(__dirname, "..")
const opencodeDir = path.join(rootDir, ".opencode")
const distDir = path.join(opencodeDir, "dist")

// Artifacts (relative to .opencode/dist/) that package.json `main`/`exports`
// (root and .opencode/) point at. A build is only complete when every one
// of these exists as a file. Exported for the install validator so the two
// lists cannot drift apart.
const DIST_ARTIFACTS = Object.freeze([
  "index.js",
  "index.d.ts",
  path.join("plugins", "index.js"),
  path.join("plugins", "ecc-hooks.js"),
  path.join("tools", "index.js"),
])
const REQUIRED_BUILD_ARTIFACTS = Object.freeze(
  DIST_ARTIFACTS.map((relativePath) => path.join(".opencode", "dist", relativePath))
)

function resolveTscEntrypoint() {
  try {
    return require.resolve("typescript/bin/tsc", { paths: [rootDir] })
  } catch {
    throw new Error(
      "TypeScript compiler not found. Install root dev dependencies before publishing so .opencode/dist can be built."
    )
  }
}

function findMissingBuildArtifacts(baseDir = rootDir) {
  return REQUIRED_BUILD_ARTIFACTS.filter((relativePath) => {
    try {
      return !fs.statSync(path.join(baseDir, relativePath)).isFile()
    } catch {
      return true
    }
  })
}

function verifyBuildArtifacts(baseDir = rootDir) {
  const missing = findMissingBuildArtifacts(baseDir)
  if (missing.length > 0) {
    throw new Error(
      `OpenCode build finished but required artifacts are missing: ${missing.join(", ")}`
    )
  }
  return missing
}

function verifyStagedArtifacts(stagingDir) {
  const missing = DIST_ARTIFACTS.filter((relativePath) => {
    try {
      return !fs.statSync(path.join(stagingDir, relativePath)).isFile()
    } catch {
      return true
    }
  })
  if (missing.length > 0) {
    throw new Error(
      `OpenCode build finished but required artifacts are missing: ${missing
        .map((relativePath) => path.join(".opencode", "dist", relativePath))
        .join(", ")}`
    )
  }
}

function runBuild() {
  // Resolve the compiler BEFORE touching anything: a failed build must
  // never destroy a previously built, working payload. Compilation goes
  // to a staging directory and is swapped into dist/ only after every
  // required artifact is verified.
  const tscEntrypoint = resolveTscEntrypoint()
  const stagingDir = path.join(opencodeDir, `.dist-staging-${process.pid}`)

  fs.rmSync(stagingDir, { recursive: true, force: true })
  try {
    execFileSync(
      process.execPath,
      [tscEntrypoint, "-p", path.join(opencodeDir, "tsconfig.json"), "--outDir", stagingDir],
      { cwd: rootDir, stdio: "inherit" }
    )
    verifyStagedArtifacts(stagingDir)
  } catch (error) {
    fs.rmSync(stagingDir, { recursive: true, force: true })
    throw error
  }

  fs.rmSync(distDir, { recursive: true, force: true })
  try {
    fs.renameSync(stagingDir, distDir)
  } catch {
    fs.cpSync(stagingDir, distDir, { recursive: true })
    fs.rmSync(stagingDir, { recursive: true, force: true })
  }

  verifyBuildArtifacts()
  require("./build-opencode-surface").buildSurface()
  require("./build-opencode-agents").buildOpencodeAgents()
}

function runCheck() {
  const missing = findMissingBuildArtifacts()
  if (missing.length > 0) {
    console.error(
      `OpenCode build artifacts are missing or incomplete:\n${missing
        .map((relativePath) => `  - ${relativePath}`)
        .join("\n")}\nRun: npm run build:opencode`
    )
    process.exitCode = 1
    return
  }
  console.log(
    `OpenCode build artifacts present (${REQUIRED_BUILD_ARTIFACTS.length} files under .opencode/dist).`
  )
}

function main(argv = process.argv.slice(2)) {
  if (argv.includes("--check")) {
    runCheck()
  } else {
    runBuild()
  }
}

if (require.main === module) {
  main()
}

module.exports = {
  DIST_ARTIFACTS,
  REQUIRED_BUILD_ARTIFACTS,
  findMissingBuildArtifacts,
  resolveTscEntrypoint,
  verifyBuildArtifacts,
  verifyStagedArtifacts,
  main,
}
