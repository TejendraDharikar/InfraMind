import path from "path";
import express, { Router } from "express";

// <repo>/agent, from src/ in development and dist/ in the image alike.
const AGENT_DIR = path.resolve(__dirname, "../../../agent");

/**
 * Serves the agent and its installer, so a server can be connected with one
 * command and no copy of this repository. Public: neither holds a secret.
 */
const agentFiles: Router = express.Router();

agentFiles.get("/agent.mjs", (_req, res) => {
  res.type("text/javascript");
  res.sendFile("inframind-agent.mjs", { root: AGENT_DIR });
});

agentFiles.get("/install.sh", (_req, res) => {
  res.type("text/plain");
  res.sendFile("install.sh", { root: AGENT_DIR });
});

export default agentFiles;
