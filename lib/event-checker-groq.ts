import { createGroqManager } from "./groq-manager";

export const EVENT_CHECKER_UNAVAILABLE_MESSAGE =
  "Event analysis is temporarily unavailable. Please try again later.";

export const eventCheckerGroq = createGroqManager({
  slots: [
    {
      slot: "primary",
      envName: "GROQ_EVENT_CHECKER_API_KEY",
      label: "Event Checker Key",
    },
  ],
  unavailableMessage: EVENT_CHECKER_UNAVAILABLE_MESSAGE,
  textModel: "openai/gpt-oss-20b",
  maxConcurrent: 2,
  maxQueueWaitMs: 8000,
});

export const hasEventCheckerGroqKey = () => eventCheckerGroq.hasUsableKey();
export const getEventCheckerGroqStatus = () => eventCheckerGroq.getStatus();
