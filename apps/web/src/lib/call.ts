import { pathOf, type AnswerOf, type AnswersJson, type Endpoint, type JsonArgs, type MayLeaveOut, type ParamsArg, type TypesOf } from "@gadaboo/contracts";
import { api, ApiError, download, upload } from "./api";

type Given<E extends Endpoint> = JsonArgs<E> & { signal?: AbortSignal; token?: string };

/** What the endpoint needs, in one flat object. call() sends JSON, so files go through callUpload(). */
export type CallArgs<E extends Endpoint> = { [Key in keyof Given<E>]: Given<E>[Key] };

/** What a file needs: its path, and how the endpoint declares its `query`. */
type FileGiven<E extends Endpoint> = ParamsArg<E["path"]> & Omit<TypesOf<E>, "answer" | "body">;
type FileArgs<E extends Endpoint> = { [Key in keyof FileGiven<E>]: FileGiven<E>[Key] };

type UploadGiven<E extends Endpoint> = FileGiven<E> & { body: FormData; signal?: AbortSignal };
type UploadArgs<E extends Endpoint> = { [Key in keyof UploadGiven<E>]: UploadGiven<E>[Key] };

/** The endpoint, or nothing at all when it doesn't take a form. */
type TakesForm<E extends Endpoint> = TypesOf<E> extends { body: infer Body } ? ([Extract<Body, FormData>] extends [never] ? never : E) : never;

/**
 * Calls an endpoint from the table in contracts: `call(endpoints.trips.get, { params: { id } })`. The parameters and
 * the query are encoded here, so pass them as they are. It goes through api(), which signs it in and throws its errors.
 *
 * Next hands a page its route params encoded. Our ids and share slugs are URL-safe, so they pass through unchanged. An
 * invite token can be set by hand, so the invite page decodes it first.
 */
export async function call<E extends Endpoint>(endpoint: E & AnswersJson<E>, ...[args]: MayLeaveOut<CallArgs<E>>): Promise<AnswerOf<E>> {
  const { params = {}, query, body, signal, token }: { params?: object; query?: object; body?: unknown; signal?: AbortSignal; token?: string } = args ?? {};
  const { method, path }: Endpoint = endpoint;
  return api<AnswerOf<E>>(pathOf(path, params, query), {
    method,
    ...(body !== undefined ? { body } : {}),
    ...(signal ? { signal } : {}),
    ...(token !== undefined ? { token } : {}),
  });
}

/**
 * Sends files and text fields to an endpoint that takes a form: `callUpload(endpoints.seed.read, { body: form })`.
 * upload() always sends a POST, so an endpoint with another method is refused.
 */
export async function callUpload<E extends Endpoint>(endpoint: E & TakesForm<E>, args: UploadArgs<E>): Promise<AnswerOf<E>> {
  const { params = {}, query, body, signal }: { params?: object; query?: object; body: FormData; signal?: AbortSignal } = args;
  const { method, path }: Endpoint = endpoint;
  if (method !== "POST") throw new Error(`callUpload sends a POST, and ${path} takes ${method}`);
  return upload<AnswerOf<E>>(pathOf(path, params, query), body, signal ? { signal } : {});
}

/** Hands an endpoint's file to the browser as a download. `fallbackName` is its name when the API gives none. */
export async function callDownload<E extends Endpoint<string, { query?: object; answer: Blob }>>(endpoint: E, fallbackName: string, ...[args]: MayLeaveOut<FileArgs<E>>): Promise<void> {
  const { params = {}, query }: { params?: object; query?: object } = args ?? {};
  const { path }: Endpoint = endpoint;
  return download(pathOf(path, params, query), fallbackName);
}

/**
 * An Idea read back after a write, which is null when someone deleted it in between. That throws what the API answers
 * for an Idea that is gone.
 */
export function ideaOrGone<Idea>(answer: Idea | null): Idea {
  if (answer === null) throw new ApiError(404, "not_found", "Activity not found");
  return answer;
}
