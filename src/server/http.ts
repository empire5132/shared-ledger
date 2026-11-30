import { ApiError } from "../shared/errors";
import { limits } from "../shared/limits";
export function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}
export async function body(request: Request) {
  if (Number(request.headers.get("Content-Length") || 0) > limits.body)
    throw new ApiError(413, "資料過大。");
  const raw = await request.text();
  if (raw.length > limits.body) throw new ApiError(413, "資料過大。");
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw Error();
    return data as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "JSON 格式錯誤。");
  }
}
