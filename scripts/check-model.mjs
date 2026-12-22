import { groqManager, hasGroqKey } from "../lib/groq-manager";

if (!hasGroqKey()) {
  console.error("Set GROQ_API_KEY (or GROQ_API_KEY_2..5) locally before checking model access.");
  process.exitCode = 1;
} else {
  const { visionModel, searchModel } = groqManager.models;
  try {
    const models = await groqManager.listModels();
    const available = [visionModel, searchModel].every((id) =>
      models.includes(id),
    );
    console.log(
      available
        ? "Vision and search models are listed. Run npm run test:research to check tool execution."
        : "Model unavailable. Check the Groq project model permissions.",
    );
    if (!available) process.exitCode = 1;
  } catch {
    console.error(
      "Could not check Groq model access. Verify the network and key.",
    );
    process.exitCode = 1;
  }
}
