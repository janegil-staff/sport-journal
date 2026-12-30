// apps/api/src/lib/errors.js
export class HttpError extends Error {
  constructor(status, code, data) {
    super(code);
    this.status = status;
    this.code = code;
    this.data = data; // Extra fields in the answer
  }
}
