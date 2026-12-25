import { pathOf, type AnswerOf, type Endpoint, type PathParams } from "@gadaboo/contracts";
import { api } from "./api";

/** `params` when the path has parameters, and nothing when it has none. */
type ParamsArg<Path extends string> = keyof PathParams<Path> extends never ? unknown : { params: PathParams<Path> };

type Given<E extends Endpoint> = ParamsArg<E["path"]> & Omit<NonNullable<E["types"]>, "answer"> & { signal?: AbortSignal; token?: string };

/** `params` when the path has parameters, and `query` and `body` as the endpoint declares them. One flat object, so an error names the key. */
export type CallArgs<E extends Endpoint> = { [Key in keyof Given<E>]: Given<E>[Key] };

/** The arguments may be left out only when no key in them is required. */
type Args<E extends Endpoint> = Partial<CallArgs<E>> extends CallArgs<E> ? [args?: CallArgs<E>] : [args: CallArgs<E>];

/**
 * Calls an endpoint from the table in contracts: `call(endpoints.trips.get, { params: { id } })`. The parameters and
 * the query are encoded here, so pass them as they are. It goes through api(), which signs it in and throws its errors.
 */
export async function call<E extends Endpoint>(endpoint: E, ...[args]: Args<E>): Promise<AnswerOf<E>> {
  const { params = {}, query, body, signal, token }: { params?: object; query?: object; body?: unknown; signal?: AbortSignal; token?: string } = args ?? {};
  const { method, path }: Endpoint = endpoint;
  return api<AnswerOf<E>>(pathOf(path, params, query), {
    method,
    ...(body !== undefined ? { body } : {}),
    ...(signal ? { signal } : {}),
    ...(token !== undefined ? { token } : {}),
  });
}
