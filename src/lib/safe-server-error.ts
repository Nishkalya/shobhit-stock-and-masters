export function safeServerError(
  message = "Unable to complete the request. Please try again.",
): Error {
  const error = new Error(message);
  error.stack = "";
  return error;
}
