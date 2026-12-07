// A failure that knows the HTTP status the portal answers with. Thrown by whatever sits behind
// a route (the scenario store, the body reader), turned into a reply by router.ts.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** A word for the reason that a caller tells apart without reading the message (`sendError` puts it in the reply). */
    readonly code?: string,
  ) {
    super(message);
  }
}
