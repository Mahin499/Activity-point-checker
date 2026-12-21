import { aiRoute } from "@/lib/ai";
export const maxDuration = 180;
export async function POST(request: Request) {
  return aiRoute(request, "classify");
}
