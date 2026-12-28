import { helperHeartbeat } from "@/lib/helper/api";

export async function POST(request: Request) {
  return helperHeartbeat(request);
}
