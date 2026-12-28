import { pairHelper } from "@/lib/helper/api";

export async function POST(request: Request) {
  return pairHelper(request);
}
