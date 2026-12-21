import { aiRoute } from "@/lib/ai";
export const maxDuration = 60;
export async function POST(request: Request) {
  return aiRoute(request, "recommend");
}
