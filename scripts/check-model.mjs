import Groq from "groq-sdk";
if (!process.env.GROQ_API_KEY) {
  console.error("Set GROQ_API_KEY locally before checking model access.");
  process.exitCode = 1;
} else {
  const target = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
  try {
    const result = await new Groq({
      maxRetries: 0,
      timeout: 10000,
    }).models.list();
    const search =
      process.env.GROQ_SEARCH_MODEL?.trim() || "openai/gpt-oss-120b";
    const available = [target, search].every((id) =>
      result.data.some((model) => model.id === id),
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
