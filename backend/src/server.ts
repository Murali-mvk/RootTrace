import "dotenv/config";
import app from "./app.js";

const PORT = Number(process.env.PORT) || 5000;

let isShuttingDown = false;

const HOST = "0.0.0.0";

const server = app.listen(PORT, HOST, () => {
  console.log("-----------------------------------");
  console.log("RootTrace backend started!");
  console.log(`Server: http://${HOST}:${PORT}`);
  console.log(`Health: http://${HOST}:${PORT}/api/health`);
  console.log("-----------------------------------");
});

async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`${signal} received. Shutting down...`);

  server.close(() => {
    console.log("HTTP server closed.");
    process.exit(0);
  });

  setTimeout(() => {
    console.error("Forced shutdown after timeout.");
    process.exit(1);
  }, 10000).unref();
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
